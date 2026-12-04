# Deployment runbook

How MovIO gets from this repo to the internet, how to set it up the first time, and what to do when it breaks.
Infrastructure as code: `render.yaml` (backend), `dashboard/vercel.json` and `website/vercel.json` (frontends), `.github/workflows/backend-ci.yml` (quality gate).

---

## 1. What runs where

```
 GitHub: codepraycode/movio (main)
   ├── backend/**   ──push──▶ GitHub Actions: backend-ci ──pass──▶ Render: movio-backend (Frankfurt, free)
   │                                                                  ├─▶ Supabase Postgres (eu-central-1, session pooler)
   │                                                                  └─▶ flespi MQTT broker (bridge runs in-process)
   ├── dashboard/** ──push──▶ Vercel: movio-dashboard
   ├── website/**   ──push──▶ Vercel: movio-website
   ├── mobile/      (not deployed; APK built locally)
   └── firmware/    (not deployed; flashed over USB)

 cron-job.org ── every 10 min ──▶ GET https://<backend>/health   (keeps Render awake and Supabase active)
```

| Piece | Host | Deploys when | Config |
| --- | --- | --- | --- |
| Backend API + Socket.io (+ MQTT bridge) | Render free web service | A push to `main` changes `backend/**` **and** `backend-ci` passes | `render.yaml` |
| Admin dashboard | Vercel | A push changes `dashboard/**` | `dashboard/vercel.json` + Vercel project settings |
| Public website | Vercel | A push changes `website/**` | `website/vercel.json` + Vercel project settings |
| Database | Supabase free | Never automatic; schema changes are applied by hand (§4.2, §5) | `backend/db/schema.sql` |

## 2. Decisions

| Decision | Why | Revisit when |
| --- | --- | --- |
| **Render's native Node runtime, no Docker** | The backend is pure Node with no native modules (`bcryptjs`, not `bcrypt`), so Docker would add a Dockerfile to maintain and slower builds without fixing any real problem. Render builds straight from `package.json`; the Node version is pinned once in `engines`. | Moving to a host that needs a container, or adding a dependency with system libraries. A Dockerfile can be added then without touching the code. |
| **One service; "workers" run inside it** | Render's free plan only offers free instances for web services, not background workers. The MQTT bridge is its own module (`features/taptrace/`) started from `server.ts`. | Paying for Render, or traffic large enough to scale the API and bridge separately. |
| **Deploy only after CI passes** (`autoDeployTrigger: checksPass`) | A push that fails to compile or lint never reaches production. The live version keeps running. | — |
| **Frankfurt region** | Supabase and the flespi broker are in the EU, and one tap makes about 9 database round trips. Keeping them inside one region makes them fast. **Render can't change a service's region after creation.** | — |
| **Supabase session pooler (port 5432)** | Supabase's direct address is IPv6-only and Render can't reach it. The session pooler is IPv4 and suits a long-running server with a connection pool. | — |

## 3. How a backend change reaches production (automatic)

1. You commit and `git push` to `main` (directly, or by merging a PR).
2. GitHub Actions runs **backend-ci**: install → type-check → lint → build (Node from `engines`).
3. If CI passes, Render pulls the commit and runs `yarn install --frozen-lockfile --production=false && yarn build`.
4. Render starts the new instance with `yarn start` and waits for `GET /health` to return **200**.
5. Traffic switches to the new instance; the old one gets `SIGTERM` and shuts down gracefully (`server.ts`).

If any step fails, **the previous version keeps serving**. Find out why in GitHub → Actions (step 2) or Render → movio-backend → Events/Logs (steps 3–4).

Pushes that touch only `dashboard/`, `website/`, `mobile/`, `firmware/`, `docs/` or `*.md` files under `backend/` don't redeploy the backend.

## 4. First-time setup (one-time, about 30 minutes)

### 4.1 Supabase connection string
1. Supabase dashboard → your project → **Connect** → **Session pooler**.
2. Copy the URI. It looks like `postgresql://postgres.<ref>:<password>@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`.
3. Put the real database password in it. Keep the string out of git and out of chat.

### 4.2 Create the tables (or wipe and recreate them)
Supabase → SQL Editor.

**New, empty project:** paste and run `backend/db/schema.sql`.

**Reset an existing database.** This **deletes every account, wallet, card, vehicle, route, trip and complaint. There is no undo.** The website's `waitlist` and `survey_responses` tables are not touched.
1. Check you are in the right project. If anything is worth keeping, export it first (Table Editor → table → Export as CSV).
2. Run `backend/db/reset.sql`.
3. Run `backend/db/schema.sql`.
4. Optional demo vehicle and route: `backend/db/seed.sql`.
5. Render → movio-backend → Environment → give `JWT_SECRET` a new long random value. Old login tokens name accounts that no longer exist; this signs them all out.
6. Restart the backend (Render → **Manual Deploy → Deploy latest commit**). At start-up it recreates the super admin (§4.8). Sign in to the dashboard with it.

When a reset ships with new code (a changed schema), do steps 2–4 and push straight away: between the two, the deployed backend doesn't match the database. Then check the Render deploy succeeded, let Vercel rebuild, and install a new APK (`mobile/release.sh`).

**Existing database, simulated trips (3 Dec 2026):** run `backend/db/migrations/2026-12-03_simulated_trips.sql` **before** pushing the backend that needs it (every report query reads `trips.is_simulated`). It adds one column with a default, so the backend that is live keeps working; safe to run twice. **Never set `SIMULATOR_ENABLED` on Render**: the Simulator is for a local backend only.

**Existing database, trip replays (4 Dec 2026):** run `backend/db/migrations/2026-12-04_trip_replays.sql` in the Supabase SQL Editor **before** pushing the backend that needs it: the new backend reads `trip_replays` at start-up and on every `/tracking/active` request through the replay list. One new table; the old backend keeps working; safe to run twice. Replays are public by default; set `REPLAYS_PUBLIC=false` on Render to keep them for admins only.

**Existing database, remote checks (3 Dec 2026):** run `backend/db/migrations/2026-12-03_device_commands.sql` in the Supabase SQL Editor **before** pushing the code that needs it. It adds two tables (`device_commands`, `device_diag`); the old backend keeps working. Safe to run twice. The flespi tokens must also allow `cmd` (backend publishes) and `diag` (units publish), as in CLAUDE.md §9.5.

**Existing database, unit health (3 Dec 2026):** run `backend/db/migrations/2026-12-03_taptrace_health.sql` in the Supabase SQL Editor **before** pushing the code that needs it. It adds two nullable columns to `taptrace_devices` (the latest `health` report and when it came) and is safe to run twice; the old backend keeps working.

**Existing database, linked phones (3 Dec 2026):** run `backend/db/migrations/2026-12-03_phone_credential.sql` in the Supabase SQL Editor (after the card enrolment migration). It adds one index, "one active phone per account"; the backend already keeps that rule in a transaction, so code pushed before the index still works, but run it first anyway. Safe to run twice.

**Existing database, card enrolment (3 Dec 2026):** run `backend/db/migrations/2026-12-03_card_enrolment.sql` in the Supabase SQL Editor **before** pushing the code that needs it. It replaces the one-row-per-card rule with "one active row per card UID and one active card per account" (so unlinking can keep history), adds the history columns and the two reading-session tables. Safe to run twice. If its last statement fails, an account has two active cards: the file's header shows the query to find them.

**Existing database, admin modules (1 Dec 2026):** run `backend/db/migrations/2026-12-01_admin_modules.sql` in the Supabase SQL Editor **before** pushing the code that needs it. It only adds columns and a table (the old backend keeps working) and is safe to run twice. `FARE_NAIRA` is now only the fallback: a fare set under Dashboard > Settings overrides it, and changing settings needs `SUPER_ADMIN_*` set. The website asks the backend for the fare (`GET /api/v1/wallet/fare`), so the backend must be live before the new website is.

### 4.3 Create the backend on Render
1. Render dashboard → **New → Blueprint** → connect GitHub → pick `codepraycode/movio`, branch `main`.
2. Render reads `render.yaml` and asks for each `sync: false` value:
   | Variable | Value now |
   | --- | --- |
   | `DATABASE_URL` | The session pooler string from 4.1 |
   | `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` | Your email and a long password of its own (§4.8) |
   | `CORS_ORIGINS` | Leave empty for now. Fill it in at 4.5, once the Vercel URLs exist |
   | `PAYSTACK_SECRET_KEY` / `PAYSTACK_PUBLIC_KEY` | Your test keys (`sk_test_…` / `pk_test_…`) |
   | `DEVICE_API_KEY` | Optional. Leave it unset and the two HTTP device endpoints (`/boarding/authenticate`, `/tracking/update`) refuse every request, which is what you want: the real reader uses MQTT. Set a long random value only if something must call them, and send it as the `x-device-key` header |
   | `FCM_SERVICE_ACCOUNT_JSON` | Optional. The Firebase service-account key that sends tap results to students' phones (§4.9). Unset = no pushes; taps still work |
   | `MQTT_BROKER_URL` / `MQTT_USERNAME` / `MQTT_PASSWORD` | `mqtts://mqtt.flespi.io:8883`, the backend's flespi token, and an empty password. Without them no TapTrace unit can reach the backend. Set them here only, not also on a laptop: the bridge allows one connection |

   `JWT_SECRET` is generated automatically.
3. **Apply.** The first build takes a few minutes. Note the URL Render gives (e.g. `https://movio-backend.onrender.com`; Render adds a suffix if the name is taken).
4. Check that it's up:
   ```bash
   curl https://<backend>/health
   # expect {"service":"movio-backend","status":"ok",...,"database":{"status":"ok",...}}
   ```

**flespi token rules (changed 2 Dec 2026, before the backend with the `config` topic goes live).** In flespi → Tokens (type ACL; everything not listed is denied), edit the two tokens, keeping their TTL:

| Token | Publish | Subscribe |
| --- | --- | --- |
| `movio-backend` | `movio/taptrace/+/config`, `movio/taptrace/+/cmd` | `movio/taptrace/+/+` |
| `taptrace-01` (one per reader, `<code>` = its `device_code`) | `movio/taptrace/<code>/events`, `/status`, `/health`, `/diag` | `movio/taptrace/<code>/config`, `/cmd` |

The old rules used a `reply` topic, which no longer exists. Today only `config` is used; `cmd`, `health` and `diag` are for the next steps. Check with `scripts/mqtt-check.sh`.

**Note:** `DEVICE_API_KEY` was added on 2 Dec 2026, after the first Blueprint. Nothing breaks if you leave it unset (the endpoints stay closed in production); Render shows it as a new, empty variable.

**Note:** `FCM_SERVICE_ACCOUNT_JSON` was added on 3 Dec 2026 (push notifications). Run `backend/db/migrations/2026-12-03_push_tokens.sql` on Supabase **before** deploying that code, then enter the key in Render → **Environment** (§4.9).

**Note:** Render asks for `sync: false` values only when the Blueprint is first created. A secret added to `render.yaml` later must also be entered by hand in Render → movio-backend → **Environment**.

### 4.4 Vercel (two projects from the same repo)
For each of `dashboard` and `website`: Vercel → **Add New → Project** → import `codepraycode/movio` → **Root Directory** = `dashboard` (or `website`) → framework **Vite** → set these env vars → Deploy.

| Project | Variable | Value |
| --- | --- | --- |
| dashboard | `VITE_API_BASE_URL` | `https://<backend>/api/v1` (**with** `/api/v1`) |
| website | `VITE_API_BASE_URL` | `https://<backend>` (**without** `/api/v1`) |
| website | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | From Supabase → Settings → API |
| website | `VITE_PAYSTACK_PUBLIC_KEY` | `pk_test_…` |

`VITE_*` values are baked in **at build time**. After changing one in Vercel, redeploy that project.

**When Vercel skips a build:** `ignoreCommand` in each `vercel.json` compares the new commit with the **last successful deployment** (`VERCEL_GIT_PREVIOUS_SHA`) and skips the build only if that folder is unchanged. Exit code `0` means skip, `1` means build. It builds if there is no earlier successful deployment, or if git can't find that commit (Vercel clones only the last 10).

### 4.5 Lock CORS to the real sites
Render → movio-backend → Environment → `CORS_ORIGINS` = `https://<dashboard>.vercel.app,https://<website>.vercel.app` (comma-separated, no trailing slash, no spaces needed) → Save. Render restarts the service.
Check that the startup log **no longer** shows `CORS_ORIGINS is not set`.

### 4.6 Keep-alive ping
Use [cron-job.org](https://cron-job.org) (free) → Create cronjob → URL `https://<backend>/health` → every **10 minutes** → Save.
This does two jobs:
- Render's free service sleeps after 15 minutes without inbound traffic, and waking it takes about a minute.
- Supabase's free project pauses after 7 days of inactivity. `/health` runs a real query.

### 4.7 Mobile app
```bash
mobile/release.sh            # build, then install on the plugged-in phone and open it
mobile/release.sh build      # build only
mobile/release.sh install    # install the APK that is already built
```
The script points the app at the deployed backend. For another one: `MOVIO_API_URL=https://<backend>/api/v1 mobile/release.sh`. The APK is `mobile/build/app/outputs/flutter-apk/app-release.apk`.

### 4.8 Super admin and admins
The **super admin** is the one account that can add and remove other admins. It is defined only by two env vars on the backend:

| Variable | Notes |
| --- | --- |
| `SUPER_ADMIN_EMAIL` | Any email you control. It can be an account that already exists |
| `SUPER_ADMIN_PASSWORD` | At least 12 characters. Make a new one; don't reuse another password |
| `SUPER_ADMIN_USERNAME` | Optional, default `admin`; used only when the account is first created |

1. Render → movio-backend → **Environment** → add the first two → Save (the service restarts).
2. Check the log for `Super admin created:` (or `updated` / `ready`). `Super admin not set up:` is followed by the reason; the rest of the API keeps running.
3. Sign in to the dashboard with that email and password → **Admins** → add others by email. They sign up in the app first, then use the same password on the dashboard. (An existing super admin session must log out and in once to see the menu item.)

How it behaves:
- **Env wins.** Every start gives that account admin rights and the password from env. To change or recover the password, edit the variable.
- **One database, one value.** A backend on your laptop that uses the same database must have the same `SUPER_ADMIN_*` values or none at all, otherwise each start overwrites the password.
- Nobody can sign up in the app with the super admin's email.
- Removing an admin takes effect on their next request. Changing a password does not end sessions that are already signed in (they expire after `JWT_EXPIRES_IN`).
- Moving `SUPER_ADMIN_EMAIL` to another address leaves the old account as a normal admin; remove it on the Admins page.

From a terminal (uses the database in `backend/.env`, and prints which one):
```bash
cd backend
yarn admin list
yarn admin add person@example.com
yarn admin remove person@example.com
yarn admin sync     # apply SUPER_ADMIN_* now, without restarting a server
```

### 4.9 Push notifications (Firebase Cloud Messaging)
Each tap's result (boarded, already on this trip, no credits) is pushed to the student's phone. One Firebase project serves the app and the backend. Free: FCM has no per-message charge (check the current Firebase pricing page before the pilot).
1. [console.firebase.google.com](https://console.firebase.google.com) → **Add project** (`movio`). Google Analytics is not needed.
2. **Add app → Android**, package name `com.movioapp.app`. Download `google-services.json` and put it in `mobile/android/app/` (gitignored). Skip the SDK steps: the repo already has them.
3. **Project settings → Service accounts → Generate new private key.** This file is a **secret**: keep it out of the repo and off chat. On the laptop: `base64 -w0 key.json`, paste the result as `FCM_SERVICE_ACCOUNT_JSON` in Render → movio-backend → **Environment** (and in `backend/.env` for local tests).
4. Run `backend/db/migrations/2026-12-03_push_tokens.sql` in the Supabase SQL Editor.
5. Build a new APK (`mobile/release.sh build`). The first sign-in asks "Allow notifications?".
6. Check: tap a linked card during a trip; the phone shows "Boarded · <plate>". Render's log shows `FCM send failed` if the key is wrong.

## 5. Day-to-day

| Task | How |
| --- | --- |
| Deploy a backend change | Commit and push to `main`. Nothing else. |
| See deploy status | GitHub → Actions (CI), then Render → movio-backend → **Events** |
| Read live logs | Render → movio-backend → **Logs** |
| Change an env var | Render → Environment → edit → Save (restarts the service; no rebuild) |
| Redeploy without a code change | Render → **Manual Deploy → Deploy latest commit** |
| Roll back | **Preferred:** `git revert <bad-commit> && git push`. It goes through CI like any change and history stays true. **Emergency:** Render → Events → an earlier deploy → **Rollback**, then fix forward with a revert, and check that Auto-Deploy is still enabled in Settings. |
| Change the schema | Edit `backend/db/schema.sql` (it creates a fresh database). For a live database with data worth keeping, also write an idempotent `ALTER` script and run it in the Supabase SQL Editor **before** pushing code that needs it. Scripts are in `backend/db/migrations/` (latest: `2026-12-03_device_commands.sql` and `2026-12-03_simulated_trips.sql`, independent of each other). |
| Add or remove an admin | Dashboard → **Admins** (super admin), or `yarn admin` (§4.8) |
| Make someone a driver / transport desk | `backend/db/roles.sql` |

## 6. Post-deploy check (2 minutes)
```bash
B=https://<backend>
curl -s $B/health                                    # status ok, database ok
curl -s $B/api/v1/tracking/public/active             # {"success":true,...}
curl -s -o /dev/null -w "%{http_code}\n" -X POST $B/api/v1/auth/login \
  -H 'Content-Type: application/json' -d '{"email":"x@x.com","password":"wrong"}'   # 401, not 500
curl -s -o /dev/null -w "%{http_code}\n" -X POST $B/api/v1/boarding/authenticate \
  -H 'Content-Type: application/json' -d '{"uid":"X","trip_id":"X"}'            # 401 (no device key), not 200
```
Then open the dashboard, log in, and check that the Fleet Map loads without CORS errors in the browser console.

## 7. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Build fails: `tsc: not found` | Build installed without devDependencies | Keep `--production=false` in `buildCommand` (`render.yaml`) |
| `/health` returns 503, logs say `ENETUNREACH` / `getaddrinfo` with `db.<ref>.supabase.co` | Direct (IPv6) connection string | Use the **session pooler** string (§4.1) |
| `/health` 503, `password authentication failed` | Wrong password, or the pooler username is missing the `.<ref>` part | Copy the string again from Supabase → Connect |
| Deploy never starts after a push | CI failed, or the commit didn't touch `backend/**` | Check GitHub → Actions; check the build filter |
| Render says the deploy was skipped because of checks | Some GitHub check on that commit failed. Could be a Vercel build if the commit also touched a frontend | Open the commit's checks on GitHub, fix, push again |
| Vercel: `canceled because the Ignored Build Step command returned exit code 0` | The project's folder hasn't changed since its last successful deployment, so there is nothing to build | Expected for unrelated pushes. If it appears on a **first** deployment, check that `ignoreCommand` handles an empty `VERCEL_GIT_PREVIOUS_SHA` (§4.4) |
| Log: `Super admin not set up: …` | Missing or short password, bad email, or the username is taken | The log line says which; fix the env var (§4.8) |
| Super admin password stops working | Another backend sharing the database started with a different `SUPER_ADMIN_PASSWORD` | Give them the same value, or clear it on one |
| Browser: `blocked by CORS policy` | The site's origin is missing from `CORS_ORIGINS`, or it has a trailing slash or a typo | Correct the env var on Render |
| Dashboard works but the website live map doesn't (or the reverse) | `/api/v1` suffix mix-up between the two `VITE_API_BASE_URL`s | See the table in §4.4, then redeploy that Vercel project |
| First request takes ~1 min | The free instance was asleep | Check that the cron-job.org ping is enabled |
| cron-job.org: `Failed (output too large)` on `/health` | Seen when the service was waking up; `/health` itself is about 150 bytes, so the likely cause is Render's loading page | Run the test again once the service is awake |
| Supabase project "paused" | No activity for 7 days | Restore it in the Supabase dashboard; check the ping |

## 8. Free-tier limits that matter (checked Nov 2026; re-check before the defence)
- **Render free web service:** sleeps after 15 min without inbound traffic. 750 instance-hours/month per workspace, which is enough for exactly **one** always-on service, so don't create a second free service. No background workers on free.
- **Supabase free:** pauses after 7 days of inactivity.
- **flespi free (checked 1 Dec 2026):** 50 MQTT sessions, 20,000 messages and 50 MiB per minute; for testing and development, limits not extendable. Tokens expire (1-year TTL here) and inactive accounts are removed after two months. Check the broker and tokens with `scripts/mqtt-check.sh`.
- **Vercel Hobby:** for personal, non-commercial projects, which fits a final-year project.

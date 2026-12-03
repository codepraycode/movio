# MovIO backend

REST API + Socket.io for MovIO, and the MQTT bridge to the TapTrace readers (registration, taps, trips, locations, health, remote checks, card linking).
TypeScript · Express · raw `pg` on Supabase Postgres · Socket.io · JWT/bcryptjs · winston · Paystack.

- Architecture, MQTT contract, data model: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md)
- Endpoints and socket events: [docs/API.md](../docs/API.md)
- Deploying, env vars in production, troubleshooting: [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md)

## Run locally
Requires Node 22 (`engines` in `package.json`) and yarn 1.
```bash
yarn install
cp .env.example .env        # fill in DATABASE_URL (Supabase session pooler) and JWT_SECRET
yarn dev                    # http://localhost:4000/health → "status":"ok"
```
Database: apply `db/schema.sql` once in the Supabase SQL Editor (and `db/seed.sql` for demo data).
To wipe an existing database run `db/reset.sql` first (`docs/DEPLOYMENT.md` §4.2). Accounts register as plain users;
driver and transport-desk roles are granted with `db/roles.sql`. Admins are managed by the super admin
(`SUPER_ADMIN_EMAIL`) on the dashboard, or with `yarn admin` (`docs/DEPLOYMENT.md` §4.8).

## Scripts
| Command | What it does |
| --- | --- |
| `yarn dev` | Run with auto-reload |
| `yarn build` / `yarn start` | Compile to `dist/` / run the compiled server (what Render runs) |
| `yarn tsc --noEmit` · `yarn lint` | Type-check · lint (CI runs both, plus build) |
| `yarn simulate <trip_id> [nfc_uid]` | **Deprecated.** Fake TapTrace: GPS every 5 s + a tap every 15 s |
| `yarn simulate:tap <trip_id> <n> [ms]` | **Deprecated.** Burst of `n` taps |
| `yarn simulate:device` | **Deprecated.** Interactive TapTrace stand-in over the REST API |
| `yarn trips list\|vehicles\|drivers\|start\|end\|end-all` | Operator tool for trips |
| `yarn admin list\|add <email>\|remove <email>\|sync` | Manage admins and the super admin |

## Environment
| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Supabase **session pooler** URI (IPv4). Not the direct `db.<ref>.supabase.co` |
| `JWT_SECRET` | yes | Long random string. Changing it logs everyone out |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | | The account that manages admins, created or updated at start-up. Password 12+ characters |
| `SUPER_ADMIN_USERNAME` | | Default `admin`; first creation only |
| `PGSSL` | | `true` for Supabase |
| `PORT` | | Default 4000; Render sets its own |
| `JWT_EXPIRES_IN` | | Default `12h` |
| `CORS_ORIGINS` | in production | Comma-separated website origins. Empty = any (dev only; warns at startup) |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY` | | Website top-up; disabled (with a warning) if unset |
| `FARE_NAIRA` | | ₦ per credit, default 200 (to be confirmed with the SUG) |
| `MQTT_BROKER_URL`, `MQTT_USERNAME`, `MQTT_PASSWORD` | | flespi broker (username = access token, no password); empty = TapTrace bridge off. Set it on one running backend only |

## Code layout
`src/features/<feature>/` holds `routes → controller → service → model` (+ `types`, `socket`). Shared code: `src/shared/` (errors, middlewares, sockets, utils). Config: `src/config/`. Every query is parameterized SQL in a `*.model.ts`.

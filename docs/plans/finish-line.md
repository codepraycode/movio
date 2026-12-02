# Plan: TapTrace self-registration, card enrolment, health and remote checks on the dashboard, reader robustness

Status: **approved 1 Dec 2026** (engineer); **revised 2 Dec**: unit health on the dashboard + remote checks from the dashboard (§2 B5–B6, §3 F4); card enrolment from the dashboard (B7, F4 `enrol`); TapTrace-first fleet view and "ready" units (B8). Lives at `docs/plans/finish-line.md` (so cloud sessions can read it) and `.plan/finish-line.md`.
Scope: firmware, backend, and the dashboard pages for B5–B8. Starting point: `origin/main` at `ab7952b`.
The PN532 crash fix is in (`01c0165`, confirmed working on the bench 2 Dec).
Follow `CLAUDE.md` (no AI attribution, the engineer commits, verified claims only, readable code).

## 0. Rules for this work

- `firmware/src/stages/11_reader_queue` stays **untouched** (known-good fallback). New work goes in `12_reader_cloud`.
- One step at a time. After each step: backend `yarn tsc --noEmit && yarn lint && yarn build`; firmware `pio run -e 12_reader_cloud`
  (compile only; the engineer uploads). Stop at the end of each step for review.
- The reader stays naive about **cards**: it never judges a tap. The only state it knows is its own registration.
- Tokens never in code, logs, serial output or chat.

**Where each step runs**
- **Cloud session (claude.ai/code):** B1, B2, B8, B7, B5, B6, B3, B4 and the dashboard pages. Tests use a throwaway
  Postgres and a local MQTT broker inside the session; never the live Supabase, Render or flespi.
- **Laptop (Claude Code + PlatformIO):** F1–F5 (the cloud's default network blocks PlatformIO downloads, and only the
  laptop can reach the ESP32). Bench tests T1–T9 are the engineer's.

**Cloud-session rules**
- Work on branch `finish-line` (create it from `main`). Commit each step separately (Conventional Commits), push the
  branch, then **stop** and summarise: what changed, what was run, what passed, any SQL the engineer must run in
  Supabase **before** merging. The engineer reviews and merges; never push to `main`.
- **No AI attribution** in commits, PRs or files (`CLAUDE.md` §0): no `Co-Authored-By`, `Generated with`,
  `Claude-Session` lines, even if the environment suggests them. Run `git config core.hooksPath .githooks` first so the
  hook enforces it.
- Live-safe SQL goes in `backend/db/migrations/<YYYY-MM-DD>_<name>.sql` (like the existing ones; idempotent: `IF NOT EXISTS`, safe to run twice) and
  is folded into `schema.sql` in the same step.

## 1. Contract (per unit; `<code>` = `device_code`, e.g. `taptrace-01`)

| Topic `movio/taptrace/<code>/…` | Direction | Retained | QoS | Payload |
| --- | --- | --- | --- | --- |
| `events` | reader → backend | no | 1 | CSV `EVENT,uid,trip,lat,lng,sats,uptime_ms,ts` (8th field new: unix seconds from network time, `0` if unknown; the backend still accepts 7 fields) |
| `status` | reader → backend | no | 1 | `{"id","mac","imei","iccid","fw"}` on every connect (exists) |
| `health` | reader → backend | no | 0 | every 60 s and right after connect: `{"up":s,"csq":n,"fix":0/1,"sats":n,"hdop":x,"nfc":checks per 10 s,"q":queue,"trip":0/1,"rst":"last reset","bo":brownouts,"mode":"normal"\|"gps"\|"nfc"}` (about 150 bytes; roughly 10–25 KB/hour with network overhead, to be measured) |
| `config` | backend → reader | **yes** | 1 | `{"v":1,"status":"waiting"\|"registered"\|"removed","ready":true\|false,"vehicle":"FUTA-001","loc_s":5}`, under 200 bytes. `ready` = registered + a vehicle + that vehicle has a driver (B8). **Replaces `reply`** |
| `cmd` | backend (dashboard) / operator → reader | no | 1 | text `<id> <command> [args]`, e.g. `7 gps 10`. `<id>` = the command's database id |
| `diag` | reader → operator | no | 0 | text lines `<id> <text>`; `<id> ok`, `<id> err <why>`; unsolicited lines use id `-` |

Retained `config` means the reader gets its current state on **every** connect, even when the backend is asleep or
the change happened while the reader was offline.

**flespi token rules** (the engineer edits these in the flespi panel; step B2 lists them for him):

| Token | Publish | Subscribe |
| --- | --- | --- |
| `movio-backend` | `movio/taptrace/+/config`, `movio/taptrace/+/cmd` | `movio/taptrace/+/+` |
| `taptrace-01` | `…/taptrace-01/events`, `/status`, `/health`, `/diag` | `…/taptrace-01/config`, `/cmd` |
| `movio-operator` (new, laptop) | `movio/taptrace/+/cmd` | `movio/taptrace/+/diag`, `movio/taptrace/+/config` |

## 2. Backend

### B1. Quick fixes (S)
- Device REST endpoints (`POST /boarding/authenticate`, `POST /tracking/update`) require header `x-device-key` =
  `DEVICE_API_KEY`. Unset key: open in development (log a warning), **closed** (401) in production. Add to `render.yaml`
  (`sync: false`), `.env.example`, `docs/DEPLOYMENT.md`.
- `trip:passengers` broadcast: drop `student_name` (check no client reads it first).
- `authenticateBoarding()`: do the open-event check, the balance check and the charge **inside one transaction**, with
  the wallet row locked (`SELECT … FOR UPDATE`). Two taps at once must charge once.
- Test: no key → 401; key → 200; two concurrent taps for one card on one trip → one charge.

### B2. Config publisher (S–M)
- New `publishConfig(deviceCode)` in the bridge: builds the `config` JSON from the device row (+ vehicle plate,
  `loc_s` = 5 for now) and publishes it **retained**, QoS 1.
- Call it: after a `status` message (instead of `notifyUnit`), after register, update (vehicle change) and remove, and
  when a vehicle's driver changes or the vehicle is deactivated (its unit's `ready` changes).
- Remove `notifyUnit` and the `reply` topic. `handleMessage` ignores `config`, `cmd` and `diag` (our own or the
  operator's traffic comes back on `movio/taptrace/+/+`).
- Write the token-rule table (§1) into `CLAUDE.md` §9.5 and `docs/DEPLOYMENT.md`.
- Test (throwaway Postgres + local broker, as in the 1 Dec bridge test): a subscriber that connects **after** a
  register still receives `registered`; remove → `removed`; vehicle change → new plate; records from a
  waiting/removed unit are ignored.

### B8. TapTrace-first fleet (M)
The **TapTrace unit** is what MovIO tracks. A vehicle and its driver are settings attached to a unit on the dashboard
(Vehicles, Driver Assignment, TapTrace Units).
- **Ready** (computed, never stored) = unit `registered` + assigned to an **active** vehicle + that vehicle has a driver.
  API returns `ready` and `missing: ["vehicle"|"driver"]`.
- **Trips need a ready unit.** The bridge starts a trip only for a ready unit; otherwise it logs what is missing and
  starts nothing. Firmware 12 also refuses the trip button while `config.ready` is false (red + long beep): the unit's
  own state, not a verdict on any card.
- **"All vehicles"** (Control Room panel, map, fit button) = units that are **on a trip** or **ready**. Each entry is the
  unit code first, then plate and driver, with its state (On trip / Ready) and last position if any. Units that are not
  ready don't appear there; the TapTrace Units page shows them with "Needs a vehicle" / "Needs a driver".
- `GET /admin/fleet` → `[{device_code, state: "on_trip"|"ready", vehicle {id, plate}, driver {id, name}, trip_id?,
  last_position?, last_seen, online?}]`; the Control Room uses it instead of building the list from trips. Live updates
  reuse the existing trip/location socket events; refetch on `trip:started` / `trip:ended`.
- Public views (website live map, student app) are unchanged: they show units on a trip only, by plate, no driver names.
- Test: unit without vehicle → not in fleet, trip start ignored with "needs a vehicle"; vehicle without driver → "needs a
  driver"; assign both → appears as Ready and `config` republished with `ready:true`; start trip → On trip; end → Ready.
- Report note (`CLAUDE.md` §14): the system is organised around TapTrace units; vehicles and drivers are attached to units.

### B5. Unit health and "online" (M)
- Bridge: accept `health` (validate like `status`; ignore unknown fields). Save the latest in `taptrace_devices.health JSONB`
  + `last_seen` (live-safe SQL script first, then `schema.sql`). Emit socket `device:health` `{device_id, health, last_seen}` **to the `admins` room only** (uses the socket auth built in B7, which comes earlier in the order).
- Online rule (computed in the API, not stored): **online** = heard from within 3 min; **offline** otherwise.
- `GET /admin/devices` returns `online`, `last_seen`, `health`.
- Dashboard, TapTrace Units: per unit a status dot (online / offline since <time>), signal bars from `csq`, GPS
  (fix + sats + HDOP), NFC (checks per 10 s; 0 = reader stuck), queue size, trip running, last restart reason, uptime.
  Updates live from the socket.
- Offline unit: show "Offline since <time>. Commands can't reach it. If it has power and stays offline, it needs a
  workshop check (modem, SIM, data plan, antenna, power)." All remote buttons are disabled while offline.

### B6. Remote checks from the dashboard (M)
- Table `device_commands(command_id, device_id, command, args, status queued|sent|running|done|failed|expired,
  requested_by, created_at, finished_at)` and `device_diag(device_id, command_id NULL, line, received_at)`; keep the last
  500 lines per unit (delete older on insert).
- `POST /admin/devices/:id/commands {command, args?}` (admin): only for an **online, registered** unit; only commands from
  the fixed list; one running diagnostic per unit. Publishes `cmd`, sets `sent`. Not retained: if the unit is offline
  the command is refused, never queued. `GET /admin/devices/:id/diag?since=` returns recent lines.
- Bridge: `diag` lines → `device_diag` + socket `device:diag` (`admins` room only); `<id> ok` / `<id> err …` / `<id> done` update the
  command's status. A command with no answer in 60 s → `expired`.
- Dashboard, unit detail: buttons **Check status**, **GPS check** (minutes: 5/10), **NFC check** (minutes: 5/10),
  **Retune NFC**, **Test lights and sound**, **Stop**, **Restart** (confirm dialog); a live console of `diag` lines under them.
  Diagnostic buttons are disabled while a trip is running (the reader refuses them anyway).
- Test (throwaway Postgres + local broker + a fake unit script that answers `cmd`): online/offline flips at 3 min;
  command → `sent` → `done`; offline unit → refused; no answer → `expired`; diag lines arrive live.

### B7. Card enrolment: link and unlink cards (M)
Flow (dashboard tab **Cards**, admin only):
1. Pick a **registered** unit (online, where it reports health) with **no trip running** → **Start card reading** (5 min, extendable).
2. Hold the card on the unit, lift, repeat: **3 separate taps** of the same card confirm it. The tab shows each UID
   seen with its count (1/3, 2/3, 3/3) live.
3. At 3/3: if the UID is already linked, show "linked to @username" (unlink first). Otherwise pick an account
   (search by username or email; only accounts **without an active card**) → **Link** → the card works at once.
4. Same tab: list of linked cards (UID, account, linked at, linked by) with **Unlink** (confirm). The account can
   then get another card; the UID can be linked to another account.

Server:
- Live-safe SQL (then `schema.sql`): on `nfc_credentials` replace `UNIQUE (nfc_uid)` with a partial unique index
  `(nfc_uid) WHERE is_active`; add a partial unique index `(user_id) WHERE is_active AND credential_type = 'mifare_card'`;
  add `linked_by`, `unlinked_at`, `unlinked_by`. Unlink = `is_active = false` + who/when (history kept, never deleted).
  New table `enrol_sessions(session_id, device_id, started_by, started_at, expires_at, ended_at)`; one open session per unit.
  Tap counts are stored (`enrol_taps(session_id, uid, count, last_at)`), not kept in memory, so a refresh or restart loses nothing.
- **Works with firmware 11 already**: while a unit has an open enrol session and **no active trip**, the bridge sends its
  `TAP` records to the session instead of logging "not charged". It counts **arrivals** per UID (each record is one
  arrival) and emits socket `enrol:tap {session_id, uid, count, linked_to}`. Nothing is charged in a session.
- With firmware 12 the session also sends `cmd enrol <min>` / `stop` (F4), and the unit's `CARD` records count the
  same way (`TAP` records are still accepted, so either firmware works).
- **Live updates: Socket.io, private.** Enrolment events carry card UIDs and account names, so build socket auth here
  (B7 comes before B5 in the order): the dashboard sends its JWT in the socket handshake; only an **admin** may join room `enrol:<session_id>`;
  `enrol:tap` and `enrol:ended` go **only to that room**. Public events (map) keep working without a token.
  Actions stay REST. On page load or socket reconnect the page calls `GET /admin/enrol-sessions/:id` (counts come from the
  database); while the socket is down it shows "reconnecting…" and polls that endpoint every 3 s.
- API (admin): `POST /admin/enrol-sessions {device_id}`, `GET /admin/enrol-sessions/:id`, `POST /admin/enrol-sessions/:id/stop`,
  `GET /admin/cards?search=`, `POST /admin/cards {uid, user_id, session_id}` (UID must have reached 3 in that session,
  account must have no active card), `POST /admin/cards/:id/unlink`, `GET /admin/users?without_card=1&search=`.
- Refuse a session on a unit that is not registered or running a trip, or offline **if it sends `health`** (firmware 11
  doesn't, so for it only "registered, no trip" is checked). Starting a trip ends the session.
- `parseRecord` accepts the new event `CARD` (same 7/8 fields); outside a session a `CARD` record is logged and ignored.
- With firmware 11, tell the admin on screen to leave ~2 s between taps: 11 doesn't queue a card whose previous tap is
  still waiting to be sent, so very quick taps can count as one.
- Test (throwaway Postgres + local broker + fake unit): 3 taps → confirmable; 2 taps → not; linked UID → shows owner;
  account with a card → refused; unlink → relink to another account works; session refused during a trip; TAP during a
  session is not charged; expiry closes it; a non-admin or anonymous socket cannot join the room or receive `enrol:tap`.
- Known limitation for the report: a MIFARE UID can be copied, so the UID alone is not a secure credential (Chapter 5:
  card authentication with keys or HCE tokens).

### B3. Device time (M)
- `parseRecord` accepts 7 or 8 fields. Use `ts` when it is sane (not more than 48 h old, not more than 2 min ahead of
  the server); otherwise server time.
- Boarding, trip start/end and location inserts take an optional time (`boarded_at`, `start_time`, `end_time`,
  `recorded_at`); default `now()`. A late TAP is charged to the trip that was active at its time (if none, logged, not charged).
- The 30 s repeat-tap window compares record times, not arrival times.
- Test: records sent 10 min late land with their own times and on the right trip.

### B4. Operator console script (S)
- `scripts/taptrace-console.sh <code>`: asks for the operator token (hidden), subscribes to `<code>/diag` and
  `<code>/config` (prints them), reads commands from the keyboard and publishes them to `<code>/cmd` with an
  increasing id. Uses `backend/node_modules/.bin/mqtt_*` like `mqtt-check.sh`. `quit` exits.
- `scripts/taptrace-fake.sh`: send the 8th field.

## 3. Firmware `12_reader_cloud` (starts as a copy of `11_reader_queue` v11.1)

New env in `platformio.ini`; new library `bblanchon/ArduinoJson@^7` (config parsing only).

### F1. Split, no behaviour change (S)
Files: `main.cpp` (setup/loop), `nfc.*` (PN532, presence, tuning, self-heal), `feedback.*` (sounds, LEDs),
`modem.*` (modem task, AT helpers, MQTT), `records.*` (queues, CSV). Test: behaves exactly like 11.1.

### F2. Receive messages (M)
- After `AT+SMCONN`: `AT+SMSUB` to `<code>/config` and `<code>/cmd` (QoS 1), **then** send `status`.
- Parse `+SMSUB: "<topic>","<payload>"` wherever it appears (it can arrive between any lines, also while waiting for
  `OK` or the `>` prompt). Hand `config` to F3, `cmd` to F4 via a FreeRTOS queue to core 1.
- Check on the bench: the exact `+SMSUB` format and the payload limit on our SIM7070G (the manual is for a sister module).

### F3. Registration state (M)
- Parse `config` with ArduinoJson; save `status`, `ready`, `vehicle`, `loc_s` in Preferences (namespace `cfg`).
  Never received → `waiting`.
- `registered`: works as now; `loc_s` sets the location interval. If `ready` is false, the trip button gives red +
  long beep and no `TRIP_START` is queued (taps are still sent, e.g. for card enrolment).
- `waiting` / `removed` ("out of service"): taps give **red + long beep**, nothing queued; trip button ignored (same
  sound); white LED two short blinks every 2 s. `status` is still sent on every connect. Leaving `registered` ends a
  running trip locally.
- Print the state at boot and on change.

### F4. Health + remote checks (M)
- `health` every 60 s and right after connect (fields in §1). NFC checks per 10 s, CSQ (`AT+CSQ`, read in the modem task
  between sends), GPS fields from TinyGPSPlus.
- Maintenance (diagnostic) modes are **refused while a trip is running** (`err trip running`), and end by themselves after their minutes
  (default 10). Taps keep being read in every mode; in `gps`/`nfc` mode they are not queued (it's a check, not service).
- **Maintenance modes reuse the proven bench code.** Port the logic from these stages, keeping their behaviour, lights,
  sounds and printed fields; change only where output goes (`diag` instead of serial) and that it must not block:
  | Mode | Port from | Notes |
  | --- | --- | --- |
  | `gps` | `stages/05f_gps_field` | Same LED/beep meanings (3 long beeps at first fix, 2 quick every 30 s while it holds). Not its deep-sleep or flash-summary parts |
  | `nfc` | `stages/03n_nfc_lab` | ARRIVE/LEAVE with read ms, dwell and hit rate; checks per 10 s; green on while a card is in range |
  | `retune` | `tuneNfc()` in `stages/11_reader_queue` | As is, including the "retries ≥ 2" rule and the step-timing line |
  | `test` | `stages/06_outputs` | One pass of each light and sound |
  Keep 11's self-healing PN532 restart and the 2 Dec library fix in every mode.

Commands (unknown → `err unknown`); each answers `<id> ok`, then lines, then `<id> done`; output goes to `diag`,
max 1 line per second, QoS 0:

| Command | Effect |
| --- | --- |
| `status` | one line: fw, uptime, reg state, queue size, CSQ, sats used/seen, HDOP, fix, NFC checks per 10 s, last reset reason, brownouts |
| `gps [min]` | every 10 s: sats seen/used, HDOP, fix, lat/lng, time to first fix since boot |
| `nfc [min]` | each tap: UID + read ms; every 10 s: checks, reads, PN532 restarts |
| `test` | green, red, white, each sound, once (someone at the box confirms) |
| `retune` | re-run NFC self-tuning (cards away), send the table, apply the result |
| `enrol [min]` | card-reading mode for B7: each card **arrival** is queued as `CARD,uid,0,lat,lng,sats,uptime_ms,ts` (priority queue, never charged); one short beep + green blink per arrival; white LED steady while the mode lasts. Still naive: no counting on the reader |
| `set loc <s>` | location interval 5–300 s, saved (the backend's `config` wins on next connect) |
| `stop` | end any diagnostic mode |
| `restart` | reply `ok`, then restart |

Modes default to 10 min and switch off by themselves. Diagnostics never block card reading; when the `diag` queue is
full, lines are dropped (counted, reported in `status`).

### F5. Robustness (S–M)
- Two queues: **records** (taps, trips; 40) and **location** (one slot, newest wins). A location never displaces a tap.
- Trip state saved in Preferences; restored at boot (send `TRIP_START` again; the backend ignores a start while one is active).
- Network time: `AT+CLTS=1` once; after registration read `AT+CCLK?` → unix seconds; stamp each record when it is made.
- Network registration wait 60 s → 120 s.

### Bench tests (engineer, in order)

| # | Do | Expect |
| --- | --- | --- |
| T1 | Flash 12, unit not yet registered | Dashboard: **Waiting** with MAC/IMEI/ICCID/fw; tap → red + long beep |
| T2 | Register on the dashboard, no vehicle yet; then assign a vehicle with a driver | Not ready: trip button → red; after assigning, within seconds: trip works, unit appears in All vehicles as Ready, then On trip |
| T3 | Remove | `removed` arrives; tap → red; restart → still removed |
| T4 | Register, then restart with the LTE antenna unplugged | Starts as registered (from flash) |
| T5 | Watch the unit on the dashboard, then unplug the SIM board's power | **Online** with signal, GPS, NFC; then **offline** within 3 min, buttons disabled |
| T5b | Dashboard: Check status, GPS check 5, NFC check 5, Retune NFC, Test lights and sound, Restart | Each runs on the box (beeps/lights) and its lines appear live on the dashboard, box closed |
| T5c | Dashboard Cards: start reading on the unit, tap a new card 3 times, link it to a test account; then unlink | 1/3 → 2/3 → 3/3 live; card boards on the next trip; after unlink it is refused |
| T6 | Trip running, take the reader offline 5 min, tap 3 cards, reconnect | All 3 taps arrive with their real times; latest location only |
| T7 | Power-cut mid-trip | Trip resumes after restart |
| T8 | Read the whole serial log | Token appears nowhere |
| T9 | Flash 11 again | Still works (fallback) |

## 4. Order

B1 → B2 (engineer: update the flespi token rules in §1 **before merging B2**, or its `config` publishes are refused) →
B8 → **B7 with firmware 11** → T5c (cards can be linked from here on) →
F1 → F2 → F3 → T1–T4 → B5 + F4 health → T5 → B6 + F4 checks (incl. `enrol`) → T5b → T5c again on firmware 12 →
B4 (laptop console, optional) → B3 → F5 → T6–T9.
Update `CLAUDE.md` §6, §9, §15 and the report log as each step lands.

## 5. Next round (not in this plan)

Transport desk (cash top-up; card linking is B7) · boarding result pushed to the student's app · measurements (tap → dashboard,
delivery rate, data per hour) · TLS on the reader (bench, alongside) · v2 provisioning (shared enrolment token, backend
mints per-unit flespi tokens) · OTA firmware (after an LTE Cat-1 module).

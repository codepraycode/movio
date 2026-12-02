# Plan: TapTrace self-registration, health and remote checks on the dashboard, reader robustness

Status: **approved 1 Dec 2026** (engineer); **revised 2 Dec**: unit health on the dashboard + remote checks from the dashboard (§2 B5–B6, §3 F4). Save as `.plan/finish-line.md`; replaces the earlier draft of the same name.
Scope: firmware, backend, and one dashboard panel (B6). Starting point: `origin/main` at `0ceaf15`.
First, commit the PN532 crash fix (`firmware/lib/PN532_I2C/PN532_I2C.cpp`, 2 Dec) if it is not in yet.
Follow `CLAUDE.md` (no AI attribution, the engineer commits, verified claims only, readable code).

## 0. Rules for this work

- `firmware/src/stages/11_reader_queue` stays **untouched** (known-good fallback). New work goes in `12_reader_cloud`.
- One step at a time. After each step: backend `yarn tsc --noEmit && yarn lint && yarn build`; firmware `pio run -e 12_reader_cloud`
  (compile only; the engineer uploads). Stop at the end of each step for review.
- The reader stays naive about **cards**: it never judges a tap. The only state it knows is its own registration.
- Tokens never in code, logs, serial output or chat.

## 1. Contract (per unit; `<code>` = `device_code`, e.g. `taptrace-01`)

| Topic `movio/taptrace/<code>/…` | Direction | Retained | QoS | Payload |
| --- | --- | --- | --- | --- |
| `events` | reader → backend | no | 1 | CSV `EVENT,uid,trip,lat,lng,sats,uptime_ms,ts` (8th field new: unix seconds from network time, `0` if unknown; the backend still accepts 7 fields) |
| `status` | reader → backend | no | 1 | `{"id","mac","imei","iccid","fw"}` on every connect (exists) |
| `health` | reader → backend | no | 0 | every 60 s and right after connect: `{"up":s,"csq":n,"fix":0/1,"sats":n,"hdop":x,"nfc":checks per 10 s,"q":queue,"trip":0/1,"rst":"last reset","bo":brownouts,"mode":"normal"\|"gps"\|"nfc"}` (about 150 bytes; roughly 10–25 KB/hour with network overhead, to be measured) |
| `config` | backend → reader | **yes** | 1 | `{"v":1,"status":"waiting"\|"registered"\|"removed","vehicle":"FUTA-001","loc_s":5}`, under 200 bytes. **Replaces `reply`** |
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
- Call it: after a `status` message (instead of `notifyUnit`), after register, update (vehicle change) and remove.
- Remove `notifyUnit` and the `reply` topic. `handleMessage` ignores `config`, `cmd` and `diag` (our own or the
  operator's traffic comes back on `movio/taptrace/+/+`).
- Write the token-rule table (§1) into `CLAUDE.md` §9.5 and `docs/DEPLOYMENT.md`.
- Test (throwaway Postgres + local broker, as in the 1 Dec bridge test): a subscriber that connects **after** a
  register still receives `registered`; remove → `removed`; vehicle change → new plate; records from a
  waiting/removed unit are ignored.

### B5. Unit health and "online" (M)
- Bridge: accept `health` (validate like `status`; ignore unknown fields). Save the latest in `taptrace_devices.health JSONB`
  + `last_seen` (live-safe SQL script first, then `schema.sql`). Emit socket `device:health` `{device_id, health, last_seen}`.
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
- Bridge: `diag` lines → `device_diag` + socket `device:diag`; `<id> ok` / `<id> err …` / `<id> done` update the
  command's status. A command with no answer in 60 s → `expired`.
- Dashboard, unit detail: buttons **Check status**, **GPS check** (minutes: 5/10), **NFC check** (minutes: 5/10),
  **Retune NFC**, **Test lights and sound**, **Stop**, **Restart** (confirm dialog); a live console of `diag` lines under them.
  Diagnostic buttons are disabled while a trip is running (the reader refuses them anyway).
- Test (throwaway Postgres + local broker + a fake unit script that answers `cmd`): online/offline flips at 3 min;
  command → `sent` → `done`; offline unit → refused; no answer → `expired`; diag lines arrive live.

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
- Parse `config` with ArduinoJson; save `status`, `vehicle`, `loc_s` in Preferences (namespace `cfg`).
  Never received → `waiting`.
- `registered`: works as now; `loc_s` sets the location interval.
- `waiting` / `removed` ("out of service"): taps give **red + long beep**, nothing queued; trip button ignored (same
  sound); white LED two short blinks every 2 s. `status` is still sent on every connect. Leaving `registered` ends a
  running trip locally.
- Print the state at boot and on change.

### F4. Health + remote checks (M)
- `health` every 60 s and right after connect (fields in §1). NFC checks per 10 s, CSQ (`AT+CSQ`, read in the modem task
  between sends), GPS fields from TinyGPSPlus.
- Diagnostic modes are **refused while a trip is running** (`err trip running`), and end by themselves after their minutes
  (default 10). Taps keep being read in every mode; in `gps`/`nfc` mode they are not queued (it's a check, not service).
- **`gps` mode** = the field test (`05f_gps_field`) on the box: white LED = searching (blinks per satellite seen), green
  = fix; 3 long beeps at first fix, 2 quick beeps every 30 s while the fix holds. `diag` every 10 s.
- **`nfc` mode** = the NFC lab (`03n_nfc_lab`): green LED stays on while a card is in range (sweet-spot finder), one
  beep per arrival; `diag` per tap (UID, read ms) and every 10 s (checks, reads, PN532 restarts).

Commands (unknown → `err unknown`); each answers `<id> ok`, then lines, then `<id> done`; output goes to `diag`,
max 1 line per second, QoS 0:

| Command | Effect |
| --- | --- |
| `status` | one line: fw, uptime, reg state, queue size, CSQ, sats used/seen, HDOP, fix, NFC checks per 10 s, last reset reason, brownouts |
| `gps [min]` | every 10 s: sats seen/used, HDOP, fix, lat/lng, time to first fix since boot |
| `nfc [min]` | each tap: UID + read ms; every 10 s: checks, reads, PN532 restarts |
| `test` | green, red, white, each sound, once (someone at the box confirms) |
| `retune` | re-run NFC self-tuning (cards away), send the table, apply the result |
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
| T2 | Register on the dashboard | Within seconds, no restart: taps green; trip works; live map shows it |
| T3 | Remove | `removed` arrives; tap → red; restart → still removed |
| T4 | Register, then restart with the LTE antenna unplugged | Starts as registered (from flash) |
| T5 | Watch the unit on the dashboard, then unplug the SIM board's power | **Online** with signal, GPS, NFC; then **offline** within 3 min, buttons disabled |
| T5b | Dashboard: Check status, GPS check 5, NFC check 5, Retune NFC, Test lights and sound, Restart | Each runs on the box (beeps/lights) and its lines appear live on the dashboard, box closed |
| T6 | Trip running, take the reader offline 5 min, tap 3 cards, reconnect | All 3 taps arrive with their real times; latest location only |
| T7 | Power-cut mid-trip | Trip resumes after restart |
| T8 | Read the whole serial log | Token appears nowhere |
| T9 | Flash 11 again | Still works (fallback) |

## 4. Order

B1 → B2 → (engineer: token rules incl. `/health`) → F1 → F2 → F3 → T1–T4 → B5 + F4 health → T5 → B6 + F4 checks → T5b →
B4 (laptop console, optional) → B3 → F5 → T6–T9.
Update `CLAUDE.md` §6, §9, §15 and the report log as each step lands.

## 5. Next round (not in this plan)

Transport desk (link card, cash top-up) · boarding result pushed to the student's app · measurements (tap → dashboard,
delivery rate, data per hour) · TLS on the reader (bench, alongside) · v2 provisioning (shared enrolment token, backend
mints per-unit flespi tokens) · OTA firmware (after an LTE Cat-1 module).

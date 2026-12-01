# CLAUDE.md — MovIO / TapTrace

**This file is the single source of truth for this repository.** It is read automatically at the start of every Claude Code session, and `AGENTS.md` points here for other tools. Everything in it is binding: follow the rules as rules, not suggestions.

- Last full rewrite: **30 November 2026**, after the TapTrace hardware bring-up was completed.
- The detailed per-feature log from July 2026 (what was built, how it was verified) is archived in `docs/DEVELOPMENT_LOG_2026-07.md`. Its hardware and deployment status lines are out of date; where it disagrees with this file, **this file wins**.
- **Keep this file current.** At the end of every session, update §15 "Where things stand" and §16 "Open items". If a decision changes, change it here in the same session.

---

## 0. Non-negotiable rules (read first)

1. **Authorship: no AI attribution, anywhere.** Every commit, PR, tag, issue, code comment, doc and report is authored by the engineer alone.
   - Never add `Co-Authored-By:`, `Generated with …`, `Claude-Session:` or any AI/assistant trailer or mention to commit messages, PR bodies or files.
   - Never pass `--author`. Commits use the engineer's own git identity (`git config user.name` / `user.email`).
   - `.claude/settings.json` disables attribution, and `.githooks/commit-msg` rejects any commit message containing such trailers. Don't bypass either (`--no-verify` is forbidden).
2. **Don't commit or push unless the engineer asks.** Prepare the change and explain it; the engineer reviews, tests and commits.
3. **Never commit secrets.** `.env*`, `firmware/include/secrets.h`, keys, tokens (including flespi MQTT tokens), passwords, Paystack keys and Supabase URLs with passwords stay out of git. Check `git status` and the diff before any commit you're asked to make.
4. **Claims must be verified.** Say "works" only for things actually run in this session: a command executed, a test passed, a response observed. Otherwise say "implemented, not verified" and name what's left for the engineer to check. Chapter 4 of the report must report real results only.
5. **Realism over assumption (FUTA / Nigeria).** Don't invent prices, fares, dates, network coverage, stakeholder answers or free-tier terms. If something is unknown, say so, say who or what can answer it, and record it in §16.
6. **Flag learning cost before adopting a new tool.** If a suggestion means learning something substantial, say so up front as part of the recommendation.
7. **Report ↔ system consistency.** The defence report (Chapters 1–5) is the requirements source. If the code must diverge from it, note the report change needed (see §14), not just the code.
8. **Approved plans get saved.** When the engineer agrees to a plan, save it in `.plan/<short-name>.md` (gitignored) before executing, and delete it when done, so an interrupted session can resume.
9. **One change at a time on the hardware.** The prototype is jumper-wired in a box and has lost connections when moved. Hardware changes go one at a time, each followed by a test. Don't suggest re-wiring what works unless it's needed.
10. **Readable over clever.** The engineer must explain every line at the defence. Prefer plain code with short comments explaining *why*.
11. **Word documents** (`.docx`) stay lightly formatted and easy to edit, unless the document's whole purpose is formal presentation.

---

## 1. The project

**MovIO** (Mobility Optimization Via Intelligent Operations) is a smart campus transport system for the **Federal University of Technology, Akure (FUTA), Nigeria**. It is the engineer's final-year Software Engineering project, defended to human examiners. It replaces FUTA's manual, cash-only, untracked shuttle service with:

- **NFC tap-to-board** on a vehicle-mounted reader called **TapTrace**. Always use this name in code, docs and the report; never "Reader Device".
- **Real-time GPS tracking** of shuttles: a live map in the student app, the dashboard and the public website.
- A prepaid **Transit Credit** wallet: 1 credit = 1 boarding; Paystack top-up online, cash top-up at the transport desk.
- An **admin dashboard**: fleet map, trips, vehicles, routes, drivers, complaints, ridership reports, and a **Sustainability panel**.

**Context and evidence (already in the report; treat as real data):**
- About 31,000 students and a 65-vehicle fleet (bus / cab / keke).
- Flat ₦200 cash fare. FUTA has never had a digital transport system.
- 104-student survey (June 2026): 78% use shuttles as their main mode; 70% rarely or never know when the next shuttle comes; 81% have been late or missed a lecture; 89% overpaid because no change was available.
- Driver interview, and a meeting with the Student Union Government (SUG), which supports a pilot.
- Most students' phones **can't** act as an NFC card, so the **physical MIFARE card is the primary credential**.
- **Field facts confirmed by the engineer:** shuttles **pick students up along the route**, not only at the park. Buses often leave the park only when full.

**SDG alignment** is a real feature, not a slogan: SDG 4 (Quality Education), SDG 9 (Industry, Innovation and Infrastructure), SDG 11 (Sustainable Cities and Communities). The Sustainability panel is real code. When choosing features, ask whether they strengthen this.

**Academic targets after the defence:**
- **FUTAJEET** (FUTA Journal of Engineering and Engineering Technology): primary target.
- **NIJOTECH** (Nigerian Journal of Technology, Scopus-indexed): once real evaluation data exists.
- Avoid "project mill" publishing services. Don't suggest other journals without the same level of verification.

**The engineer:** a young practising software engineer in Nigeria, ambitious, wants depth and to genuinely learn. Strong in TypeScript / React / Vite. **Newer to Flutter and to embedded C++ (ESP32)**, so for those: smaller steps, explain the reasoning, prefer pictures and diagrams for hardware steps. Works on **Linux** (HP EliteBook x360 1040 G5, 8 GB RAM), tests on a **physical Android phone**, uses **VS Code + PlatformIO** for firmware, **yarn** for JS, and **Linear** for issues (task codes like `BE-9`, `HW-2`, `PSD-151`).

---

## 2. Repository structure (monorepo)

```
movio/
  backend/     Node.js + Express + TypeScript API: REST, Socket.io, (MQTT bridge: planned)
  dashboard/   React + Vite admin dashboard (Vercel)
  website/     React + Vite public site: landing, survey, waitlist, live map, top-up (Vercel)
  mobile/      Flutter student app (Android only; APK sideloaded)
  firmware/    ESP32 TapTrace firmware (PlatformIO); one environment per bench-test stage
  docs/        Test plan, design brief, project brief, readiness notes, development log
  scripts/     Repo-wide helper scripts (MQTT broker check)
  .githooks/   commit-msg hook that blocks AI attribution trailers
  .claude/     Claude Code project settings (attribution disabled)
  .plan/       Approved plans in progress (gitignored)
```
Parallel tracks: hardware (`firmware/`) and software (everything else) progress independently and meet at the MQTT integration (§9).

---

## 3. System architecture

### 3.1 Logical
```
 TapTrace (ESP32 + PN532 + NEO-6M + SIM7070G)
      │  MQTT over TLS, MTN 2G (outbound only)
      ▼
 flespi MQTT broker (free plan, EU: Netherlands)
      │  MQTT (mqtts://…:8883)
      ▼
 Backend (Express + Socket.io + MQTT bridge) ── Supabase Postgres (eu-central-1)
      │  REST + Socket.io
      ├─ Dashboard (Vercel)     ├─ Website (Vercel)     └─ Student app (Android)
```
- **Two channels, by design** (Chapter 3): devices use **MQTT** only; human clients use **HTTPS/REST + Socket.io** with JWT.
- **Why MQTT and not HTTP from the device:** this was the report's design and the engineer's explicit choice; an HTTPS shortcut was considered and rejected. Also, MTN gives the reader a **private address behind carrier NAT** (10.x.x.x was measured), so nothing can connect *to* the reader; it must connect *out* to a broker.

### 3.2 Deployment
**Runbook: `docs/DEPLOYMENT.md`.** It covers first-time setup, env vars, rollback and troubleshooting. Infrastructure as code: `render.yaml`, `dashboard/vercel.json`, `website/vercel.json`, `.github/workflows/backend-ci.yml`.

- **Backend:** Render free web service, **Frankfurt**, **native Node runtime (no Docker)**. Auto-deploys on push to `main` when `backend/**` changed **and** `backend-ci` passed (`autoDeployTrigger: checksPass`). There's **one** service: the MQTT bridge and any future "workers" run **inside** it, because Render has no free background workers.
- **Dashboard, website:** two Vercel projects from this repo (Root Directory `dashboard` / `website`). They rebuild only when their own folder changes.
- **Database:** Supabase, connected through the **session pooler** (the direct host is IPv6-only and unreachable from Render). Schema changes are applied by hand in the SQL Editor **before** pushing code that needs them.
- **Keep-alive:** cron-job.org → `GET /health` every 10 min (Render sleeps after 15 min idle; Supabase pauses after 7 days).
- **Defence day:** use the deployed backend, kept warm; the local backend is the fallback.
- **Rules for changes:**
  - Keep `buildCommand`'s `--production=false` (Render applies env vars to the build too).
  - New secrets go in `render.yaml` as `sync: false` **and** are entered in the Render dashboard by hand.
  - Node is pinned only in `backend/package.json` `engines`.
  - Update `docs/DEPLOYMENT.md` in the same commit as any deploy change.

---

## 4. Tech stack and confirmed decisions (don't swap silently)

| Area | Choice | Why / note |
| --- | --- | --- |
| Backend | Node + **Express** + **TypeScript**, feature folders `backend/src/features/*` | Express kept over Fastify/Nest: no framework switch under deadline |
| DB access | Raw **`pg`**, parameterized SQL only, no ORM | Every query visible and explainable at the defence |
| Database | **Supabase** Postgres (free) | Pauses rather than deletes when idle (Render's free Postgres deletes after 30 days). RLS **enabled with no policies** on app tables, which locks out PostgREST; the backend connects as `postgres` (bypasses RLS), so all authorization is in Express |
| Realtime | **Socket.io** | Events in §7.3 |
| Auth | JWT + **`bcryptjs`** (not `bcrypt`, whose native build failed) | Roles: `user`, `driver`, `transport_personnel`. Admin is a separate `is_admin` flag, granted only by SQL (`db/roles.sql`) |
| Validation / errors | `class-validator` DTOs, `AppError` hierarchy, central error middleware, `{success,message,data}` envelope | |
| Logging | `winston` (+ `morgan`) | |
| Payments | Paystack (test mode), dependency-free wrapper `shared/utils/paystack.ts` | Server-side verification, idempotent crediting |
| Device ↔ backend | **MQTT** via **flespi** free plan, `mqtt.flespi.io:8883` (`mqtt` npm package already in `backend/package.json`) | Self-hosted Mosquitto doesn't fit Render (HTTP only). Chosen 1 Dec 2026: HiveMQ Cloud Serverless (earlier choice) retires 31 Dec 2026 and takes no new clusters. flespi over EMQX Serverless: persistent sessions up to 10 days (EMQX: 2 h), handshake verifies without SNI. Free plan is for testing/development, limits not extendable |
| Dashboard | React + Vite + Tailwind, Leaflet/OSM, `recharts`, `lucide-react`, IBM Plex fonts | Design brief: `docs/admin_design_brief.md` |
| Website | React 19 + Vite (Rolldown, React Compiler) + Tailwind v4, Supabase-direct for survey/waitlist only | Same Supabase project as the backend |
| Mobile | Flutter, Android only; `flutter_map`, `flutter_nfc_kit`, `geolocator`, `connectivity_plus`, `flutter_secure_storage` | Green MovIO brand (`#22c55e→#0f7a52`) |
| Firmware | **ESP32** + Arduino core via **PlatformIO** | Not Raspberry Pi: cost, power, boot time, no SD card |
| Cellular | **SIM7070G** on **2G GPRS** (MTN) | MTN doesn't publicly offer LTE-M/NB-IoT; the module doesn't do ordinary 4G. Production recommendation: an LTE Cat-1 module (e.g. A7670) |
| Package managers | **yarn** (backend, dashboard, website), `pub` (mobile), PlatformIO (firmware) | |
| Commits | Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`) | Repo goes public after the defence; keep history clean |

---

## 5. TapTrace hardware: as built (verified on the bench, Nov 2026)

### 5.1 Parts
- **ESP32 DevKit**: ESP32-D0WD-V3 rev 3, 38-pin, CP2102 USB-serial, **Micro-USB**, 4 MB flash. Mounted **upside down** on a foam pad in the box, with M-F jumpers on its pins.
- **PN532 V3 NFC** in **I2C** mode: DIP switch **1 = ON, 2 = OFF**; only the 4-pin I2C header is fitted.
- **NEO-6M GPS** (GY-GPS6MV2), using the **SIM7070G kit's 25×25 mm ceramic patch** (longer cable), mounted **outside, flat on top of the box, silver face up**.
- **SIM7070G** on an **AND Technologies BK-7000 V2** breakout, with the "Full Band LTE" flexible strip antenna on the **LTE** u.FL socket. The **GPS** u.FL socket is unused (receive-only; safe empty). Micro-SIM in a hinged OPEN/LOCK holder: it must be slid to **LOCK**.
- **MH-FMD buzzer module**: **passive** buzzer with its own PNP transistor, **low-level trigger**.
- Green, red and white 5 mm LEDs (100 Ω each); a 12×12 tactile **trip button** mounted in a cable gland on the box wall.
- White PVC junction box; cable glands; power bank **outside** the box.

### 5.2 Pin map
| Function | ESP32 pin | Notes |
| --- | --- | --- |
| PN532 SDA / SCL | **G21 / G22** | **External 4.7 kΩ pull-ups to 3.3 V** (the module has none); 100 kHz |
| GPS TX → ESP RX | **G16** | UART2, 9600 baud |
| GPS RX ← ESP TX | **G17** | |
| SIM T (module TX) → ESP RX | **G32** | UART1, **9600 baud**, direct wire |
| SIM R (module RX) ← ESP TX | **G33** | **Direct wire.** R goes into a transistor stage on the BK board made for 3.3 V MCUs; resistor dividers on R stopped it working |
| SIM K (PWRKEY) | **G25** → 1 kΩ → **2N2222A** base; emitter → GND; collector → K | G25 HIGH for **1.5 s** toggles the module on/off. Optional for the final board: 10 kΩ base–emitter |
| Green / red / white LED | **G26 / G27 / G14** | 100 Ω each (~13 mA); 330 Ω was too dim |
| Buzzer module I/O | **G4** | VCC = **3.3 V** (on 5 V the ESP32 can't switch it off). Driven with `tone(2700 Hz)`; pin idles **HIGH** |
| Trip button | **G13** | `INPUT_PULLUP`, to GND |
| EN (reset) | **EN → 100 µF → GND** | Electrolytic, + leg to EN. Lets it start unattended on a power bank (0.1 µF wasn't enough). Uploads still work |

### 5.3 Power
- **Breadboard rails:** left = **3.3 V** (ESP32 regulator) for the PN532 and buzzer; right = **5 V** (ESP32 V5 = USB 5 V) for the GPS. **The NEO-6M needs 5 V**: on 3.3 V its onboard regulator browned out and it rebooted in a loop.
- **ESP32 and SIM board need SEPARATE 5 V sources** (observed 1 Dec 2026). Both on one power bank (33,000 mAh, 5 V 3 A outputs): the ESP32 restarted when the SIM board was plugged in, and again once the module started sending data, after which the module was found switched off. On separate sources (ESP32 on the laptop, SIM on the power bank) everything works. Bench/defence: two power banks, or a power bank + wall charger. Suspected cause: the module's 2G transmit bursts dip the shared 5 V (confirm with the `[BOOT]` brownout counter in `10_reader_online`).
- **SIM board:** powered from its own **micro-USB** from the power bank. **Never** feed USB and the V pin at the same time. **Cable quality matters:** a thin USB cable stopped it registering on the network.
- **Prototype:** USB power bank outside the box. **Vehicle target (report only):** 12/24 V → LM2596 buck to 5 V + fuse + TVS + BMS-protected battery backup.

### 5.4 Behaviour on the bench (firmware `10_reader_online`)
- **Passengers:** **green** + 1 beep = boarded; **red** + 2 beeps = refused; **red + 1 long beep** = tapped with no trip running.
- **Driver (white LED):**
  - **off** = no trip
  - **steady with a short blink-off** = a location with a GPS fix was **sent**
  - **fast flashing (2 Hz)** = trip running but **no GPS fix**
  - **steady, no blinks** = trip running but nothing getting through (network)

  The white LED is driven by a 20 ms `Ticker` callback, not the main loop: loop-driven flashing showed aliasing.
- **Boarding rule:** cards are accepted **only while a trip is active** (every boarding belongs to a trip). The button toggles the trip.

### 5.5 Measured results (for Chapter 4; details are in the report update log)
- **NFC:** reliable after three fixes:
  - board taken off the laptop's metal casing (it was shorting pins)
  - external 4.7 kΩ pull-ups
  - I2C bus recovery + `Wire.setTimeOut(25)`; the default ~1 s timeout during PN532 clock stretching made reads take ~1,030 ms

  The PN532 reads **through the PVC wall** (13.56 MHz magnetic near field).
- **GPS:** attempt 1 (27 Nov, beside a building, antenna near the ESP32): no fix. Attempt 2 (30 Nov, open compound, antenna on top of the box): **first fix in 144 s**, up to **16 satellites in view / 10 used**, **best HDOP 0.9**, position about 7.2884 N, 5.1505 E. After a restart: fix in **4 s** (hot start).
- **Cellular (MTN project SIM):**
  - registered on MTN Nigeria (621-30), **GSM 900**, −48 to −75 dBm
  - data session up (IP 10.24.66.62 / 10.146.41.200)
  - ping to 8.8.8.8: **236–449 ms**, about 1 in 3 lost (normal on 2G)
- **Module configuration** (set over its USB AT port, persists): `AT+IPR=9600`, `AT+CNMP=13` (GSM only; registers in seconds). APN `web.gprs.mtnnigeria.net` (set at each data session). `AT&W` isn't needed on this module.
- **MQTT end to end:** the reader published to a **public test broker** (`test.mosquitto.org`, topic `movio/futa-tt7k3q/reader1`) over MTN 2G: **32 of 32 records delivered**, each sent about 1 s after creation.
- **Known electrical issue:** current bursts when the module transmits disturb the shared ground (`����` garbage on the ESP32's USB serial). The data link survived. Fix when convenient: a **second GND wire** SIM G ↔ − rail, and shorter T/R wires.

### 5.6 Module diagnostics over USB (Linux)
With the SIM board's USB plugged into the laptop, it appears as **six** `ttyUSB` ports (Linux `option` driver, USB ID `1e0e:9206`). The **last** one is the AT port. Open it with pyserial; `pio device monitor` exits silently on the non-AT ports (they give "broken pipe"). ModemManager is disabled on the engineer's machine.

---

## 6. Firmware (`firmware/`)

- **PlatformIO:** `espressif32` platform 7.0.1, Arduino core 2.0.17, `board = esp32dev`. **One `[env:…]` per bench stage**, selected with `build_src_filter = -<*> +<stages/NN_name/>`. Libraries: TinyGPSPlus (`lib_deps`); the Elechouse PN532 library in `lib/`.
- **Environments:**
  | Env | Purpose |
  | --- | --- |
  | `01_board_check` | Chip info, serial sanity |
  | `02_i2c_scanner` | Finds the PN532 at 0x24 |
  | `03_pn532_uid` | Card UID reader with bus recovery; prints read-cycle time |
  | `04_gps_raw` | Raw NMEA stream (checks GPS wiring and data) |
  | `05_gps_fix` | Fix + satellites in view / used / HDOP on serial |
  | `05q_gps_quiet` | ESP32 in deep sleep; watch the GPS's own LED (noise-free test) |
  | `05f_gps_field` | Field test: **sounds only on fix** (3 long beeps at first fix, 2 quick every 30 s); white LED = most satellites seen; green = fix (slow blink = had a fix); our red = no GPS data. Saves a summary to flash: plug in and read `PREVIOUS RUN` within 5 min |
  | `06_outputs` | LEDs / buzzer / button test (`g r s b a`) |
  | `07_reader_core` | Offline reader: NFC + GPS + LEDs + button, CSV on serial |
  | `09_sim_bridge` | Plain serial↔modem bridge |
  | `09b_sim_probe` | Bridge at **9600** + `?` (baud × polarity probe), `!` (invert TX), `#` (next baud), `~` (PWRKEY pulse); special keys only **alone at the start of a line** |
  | `10_reader_online` | **Current main firmware.** Reader core + FreeRTOS **modem task** on core 0 (PWRKEY on, register, data, MQTT, publish queue of 40, auto-reconnect) |
  | `08_battery_monitor` | Vehicle-version placeholder |
- **Record format today** (CSV, `10_reader_online`): `EVENT,uid,allowed,lat,lng,sats,uptime_ms` with `BOARDING`, `TAP_NO_TRIP`, `TRIP_START`, `LOCATION` (every 5 s, fixed schedule), `TRIP_END`; `NOFIX` when no position. The **allowed list is hard-coded** (`C137606A`, `61F3FFB0`) until the backend decides (§9).
- **Bench card UIDs** (uppercase hex, no separators, the exact format the backend must store): `C137606A`, `61F3FFB0`, `42C7D605` (4-byte MIFARE Classic), `0E7B322318FE24` (7-byte).
- **Bench rules:**
  - After uploading anything that uses the PN532, **unplug USB for 10 s** so the PN532 fully resets.
  - Beep (continuity) tests only with **power off**.
  - Never rest boards on metal.
  - Switch the SIM module on (green LED blinking) before any UART test.
  - SIM network LED: ~1 blink/s = searching; 1 per 3 s = registered; fast = data session open.
- **Secrets:** when the reader's flespi token is added to the firmware, put it in `firmware/include/secrets.h` (gitignored) with a committed `secrets.example.h`. Never hard-code passwords in `src/`.
- **Architecture going forward:** keep the two-task split. NFC + lights + buzzer + button stay on core 1 and must never wait on the network; the modem task owns UART1.

---

## 7. Backend (`backend/`)

### 7.1 Structure
- `src/server.ts` (HTTP + Socket.io)
- `src/app.ts` (routes)
- `src/config/` (env, db pool with a 5 s connect timeout, security)
- `src/shared/` (middlewares, errors, sockets, utils: jwt, logger, paystack, health)
- `src/features/<feature>/` with `*.routes.ts → *.controller.ts → *.service.ts → *.model.ts` (+ `*.types.ts`, `*.socket.ts`)
- Features: `auth, boarding, complaints, reports, routes, taptrace, tracking, trips, users, vehicles, wallet`
- `taptrace` holds unit registration (`devices.*`); the MQTT bridge in it is still planned (§9)

### 7.2 Endpoints (prefix `/api/v1`)
| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` (no prefix) | — | DB `SELECT 1`, latency, uptime; 503 if the DB is down |
| POST | `/auth/register`, `/auth/login` | — | Register takes `username`, `email`, `password` only (every account gets a wallet); login by email |
| GET/PATCH | `/users/me` | JWT | Own profile; PATCH sets `full_name`, `matric_no`, `phone` (all optional, `""` clears) |
| POST | `/boarding/authenticate` | **open (TODO: device auth)** | `{uid, trip_id, latitude?, longitude?}` → **tap-in** (−1 credit, transaction) / **tap-out** (toggle) / refused (`unrecognized_or_inactive_card`, `insufficient_credits`) |
| GET | `/boarding/my-trips` | JWT | Own boarding history |
| POST | `/tracking/update` | **open (TODO: device auth)** | GPS point for a trip |
| GET | `/tracking/active` | any JWT | Active trips + last position + occupancy |
| GET | `/tracking/public/active` | — | Same, without driver names (website) |
| POST | `/trips/start`, `/trips/:id/end` | driver | One active trip per vehicle; only the starter can end |
| GET | `/wallet`, `/wallet/transactions` | JWT | Own wallet |
| POST | `/wallet/topup-cash` | transport_personnel | Cash top-up |
| POST | `/wallet/topup-app/initiate`, `/verify` | — | Paystack top-up by matric/email (returns only a first name) |
| POST | `/complaints`, `/complaints/public` | JWT / — | Complaints; guest complaints and account-deletion requests |
| GET/PATCH | `/admin/complaints[/:id]` | admin | |
| GET | `/admin/reports/ridership?groupBy=route\|vehicle\|day` | admin | |
| GET/POST/PATCH | `/admin/vehicles[/:id]`, `/admin/vehicles/:id/assign-driver` | admin | Vehicle CRUD (deactivate, no delete), assigned driver |
| GET/POST/PATCH | `/admin/routes[/:id]`; GET `/routes` | admin / JWT | Routes with JSONB stops |
| GET | `/admin/users?role=`, `/admin/trips` | admin | |
| GET/POST/PATCH | `/admin/devices[/:id]` | admin | TapTrace units: register, assign to a vehicle, deactivate (no delete). `device_code` can't be edited; one active unit per vehicle |
| POST | `/admin/devices/:id/accept-hardware` | admin | Accept a changed board, modem or SIM |

In this table `admin` means an account with `is_admin`.

**There is no endpoint to link an NFC card to a student yet.** Credentials are only created by the simulator scripts and `db/seed.sql` (§10 Phase 4).

### 7.3 Socket.io events (server → clients)
- `location:update` (a GPS row)
- `trip:started` (same row shape as `/tracking/active`)
- `trip:ended` `{trip_id}`
- `trip:passengers` `{trip_id, passenger_count, action, student_name}`

Sockets are **not** required to authenticate yet (known limitation).

### 7.4 Data model highlights (`db/schema.sql` is the source of truth, applied by hand)
- `users(username UNIQUE, email UNIQUE, password_hash, full_name?, matric_no? UNIQUE, phone?, role, is_admin)`; names lowercased, `matric_no` free-format, uppercased, **not verified**
- `nfc_credentials(nfc_uid UNIQUE, credential_type mifare_card|hce_phone, is_active)`
- `vehicles(assigned_driver_id)`, `routes(stops JSONB)`
- `taptrace_devices(device_id, device_code UNIQUE, vehicle_id, sim_number, firmware_version, last_seen, hardware_mac, modem_imei, sim_iccid, pending_hardware JSONB, is_active, registered_at)`; at most one **active** unit per vehicle
- `trips(device_id, status)`, `location_updates`
- `transit_wallets`, `credit_transactions`
- `boarding_events(alighted_at NULL while aboard)`
- `complaints(category, contact_*)`
- Enums are `VARCHAR` + `CHECK`, not native Postgres enums.

### 7.5 Dev scripts (from `backend/`)
- `yarn simulate <trip_id> [nfc_uid]`
- `yarn simulate:tap <trip_id> <n> [ms]`
- `yarn trips list|vehicles|drivers|start|end|end-all` (operator backdoor)
- `yarn simulate:device` (interactive TapTrace stand-in over the real REST API)

### 7.6 Env (`backend/.env.example`)
- `PORT`, `DATABASE_URL`, `PGSSL`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `MQTT_BROKER_URL` (`mqtts://mqtt.flespi.io:8883`), `MQTT_USERNAME` (the backend's flespi token), `MQTT_PASSWORD` (empty with flespi)
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `FARE_NAIRA` (default 200, still to be confirmed with the SUG)
- `CORS_ORIGINS` (comma-separated; required in production)

---

## 8. Clients (status as of July 2026; see the development log for details)
- **Dashboard** (`dashboard/src/pages`): Login, Overview (Fleet Map: polling + `location:update` socket), TripMonitoring (`count/capacity`), Vehicles, Devices ("TapTrace Units"), Routes, DriverAssignment, Complaints, RidershipReport, Sustainability (fuel per trip is an **admin-entered estimate**, labelled as such, until a real figure arrives).
- **Website:** landing (honest Live/Coming badges, SDG section), survey, waitlist, live map, `/topup` (Paystack), `/complaint`, `/delete-account`, privacy, terms.
- **Mobile** (`mobile/lib/features`): splash, onboarding, auth (secure storage, session-expiry handling), home, live map (sockets), wallet + credit history, my trips, complaints, routes, profile, legal, help, connectivity banner, NFC/HCE capability check (`nfc_setup_screen.dart`).
  - The NFC screen **only detects** capability. Tapping happens on TapTrace.
  - **HCE phone boarding isn't supported by the firmware:** phones present a random UID, and reading their token needs an ISO-DEP exchange the firmware doesn't do. Cards are the defence path.

---

## 9. TapTrace ↔ backend integration (PLANNED, the next big piece)

**Status:** unit registration is built (1 Dec 2026); **the bridge is not**. The backend has the `mqtt` dependency and `MQTT_*` env vars but **no MQTT client yet**. The firmware publishes CSV to a public test broker.

### 9.1 Decisions agreed
- **The backend decides green/red**, using the existing `authenticateBoarding()` (credits, tap-in/out). The reader shows the result.
- **Local fallback:** if no reply arrives within **~3 s**, the reader decides from a cached allowed list and marks the record `offline:true`. The backend processes it when it arrives (Chapter 3's "degraded offline mode").
- **Trip start/stop** comes from the reader's button. The backend maps **device → vehicle → that vehicle's `assigned_driver_id`** and calls the existing trip service. No driver JWT is involved. The report's "driver taps a personal card to start a shift" is a possible later enhancement.
- **Device identity = MQTT credentials** (one flespi ACL token per reader, sent as the MQTT username) **+ the topic**. This closes the "device endpoints are open" TODO for the MQTT path.
  - Token ACLs (created 1 Dec 2026, 1-year TTL): `movio-backend` publishes `movio/taptrace/+/reply`, subscribes `movio/taptrace/+/+`; `taptrace-01` publishes `movio/taptrace/taptrace-01/+`, subscribes `movio/taptrace/taptrace-01/reply`.
  - **Unit identity (agreed 1 Dec 2026):** `device_code` (`taptrace-01`; 3–32 of `a-z 0-9 -`) names the unit in topics and the token ACL and is written on the box. `device_id` (UUID) stays the database key. To rename a unit, deactivate it and register a new one.
  - **Hardware IDs** (ESP32 MAC, modem IMEI, SIM ICCID) only **identify** the parts; the token is what authenticates. The first report is saved; a different value is held in `pending_hardware` until an admin accepts it. It warns and never blocks. Keep real IMEI and ICCID values out of the repo.
- **Timestamps:** the reader stamps records with **network time** (the module receives it, `*PSUTTZ` / `AT+CCLK?`). The backend uses the device time when sane, so queued offline records keep their real time.
- Keep the **HTTP device endpoints** for the simulators, but plan to require a device API key there before production.

### 9.2 Proposed contract (finalise in Phase 2; JSON, compact)
- Topics: `movio/taptrace/<device_id>/boarding | location | trip | status`. The reply topic is `movio/taptrace/<device_id>/reply` (the device subscribes).
- `boarding`: `{"uid":"C137606A","lat":7.2884,"lng":5.1505,"ts":1796070000,"seq":42,"offline":false}`
- `location`: `{"lat":…,"lng":…,"sats":10,"hdop":0.9,"ts":…}`
- `trip`: `{"action":"start"|"end","ts":…}`
- `status` (on each connect): `{"mac":"AA:BB:CC:DD:EE:FF","imei":"…","iccid":"…","fw":"11.0"}`
- `reply`: `{"seq":42,"result":"tap_in"|"tap_out"|"refused","reason":"insufficient_credits","name":"Ada O."}`
- QoS 1 (flespi supports QoS 0 and 1). The backend subscribes with a **persistent session** (`clean: false`, fixed client ID) so messages wait at the broker while it restarts; flespi keeps persistent sessions up to 10 days, with 100 MiB session storage on the free plan.

### 9.3 Backend bridge (planned `backend/src/features/taptrace/`)
- Connect with `mqtt` (`mqtts`, username/password from env), subscribe to `movio/taptrace/+/+`, and validate payloads.
- Look up `taptrace_devices` by `device_code` (ignore unknown or deactivated units) and the active trip for the device's vehicle; update `last_seen`.
- On `status`, check lengths (MAC ≤17, IMEI ≤20, ICCID ≤22, firmware ≤20), then call `recordHardwareReport()` in `devices.service.ts` (written and tested, not yet called).
- Call the boarding, tracking and trip services, **reuse the existing socket emitters**, and publish replies.
- Degrade gracefully if the `MQTT_*` vars are unset (log a warning; REST keeps working).

### 9.4 Latency budget (target: tap → result in under 2 s)
2G round trips measured 236–449 ms. Broker ↔ backend ↔ database in Frankfurt should take tens of milliseconds. **Measure end to end** (Phase 5). If it's over 2 s, collapse the boarding queries into one SQL call.

### 9.5 flespi + SIM7070G TLS (risk to retire first, Phase 1)
- **Verified 1 Dec 2026:** from the laptop, `scripts/mqtt-check.sh` passed both directions and the topic limit. The module's `AT+SMCONF=?` allows USERNAME 256, PASSWORD 512, CLIENTID 128, TOPIC 128, MESSAGE 1024 characters.
- **Not yet verified:** the module's TLS connection. flespi's certificate chains to **GlobalSign Root CA - R6** (checked with `openssl`).
- Settings: `AT+CSSLCFG="SSLVERSION",1,3`, `AT+CSSLCFG="SNI",1,"mqtt.flespi.io"`, `AT+SMCONF="URL","mqtt.flespi.io",8883`, `AT+SMCONF="USERNAME","<reader token>"`, `AT+SMSSL=…`, `AT+SMCONN` (from SIMCom's SIM7070/7080/7090 MQTT(S) and SSL application notes).
- **Test by hand first** with the `09b_sim_probe` bridge: first without server-certificate validation (`AT+SMSSL=1,"",""`), then with the root certificate uploaded. If only the unverified form works, record it as a limitation.
- **Fallback if it fails:** a public broker plus HMAC-signed payloads for the demo, recorded honestly. The backend code stays broker-agnostic.

---

## 10. Roadmap (phases agreed 30 Nov 2026)
| Phase | Work | Proves |
| --- | --- | --- |
| 0 | Fresh repo push (with `firmware/`); this `CLAUDE.md`; deployment prep (CORS env, Node pin, migration) | Clean base |
| 1 | flespi broker + 2 tokens (backend, `taptrace-01`); SIM7070G TLS test by hand | Go or no-go on flespi |
| 2 | Register `taptrace-01` on the dashboard + backend MQTT bridge + deploy to Render | Reader → backend → dashboard |
| 3 | Firmware v11: JSON + reply topic + backend-decided feedback + 3 s fallback + network time + TLS + `secrets.h` | The real tap flow |
| 4 | Card enrolment: admin/transport-desk endpoint + dashboard page; reader "enrol mode" that publishes a tapped UID for the form | Real students, real cards |
| 5 | Measure tap latency, location latency and data usage; tune; fill in Chapter 4 | Report numbers |
| Finishing | LEDs through the lid next to the tap spot; second GND wire; seal unused holes; soldered board later | Defence-ready box |

---

## 11. Testing
- **Primary strategy: manual**, with `docs/MovIO_Manual_Test_Plan.md` as the case table, mapped to the report's requirements. When a feature is "done", add or update its cases. **Done means tested.**
- Backend: run `yarn tsc --noEmit`, `yarn lint`, `yarn build` after changes, plus live `curl` checks against a real database when possible.
- Mobile: `flutter analyze`, `flutter test`. On-device checks are done by the engineer.
- Firmware: you can't compile here without the toolchain, so say so. The engineer runs `pio run -e <env> -t upload` and pastes the output. Always give the exact expected output to compare against.
- Keep any automated tests light: no heavy frameworks under this timeline without discussion.

---

## 12. Conventions
- SQL: parameterized only; never string-built.
- Every unauthenticated or incomplete endpoint gets an inline `// TODO` explaining what's missing and why. These form Chapter 4's honest "known limitations".
- Feature-first structure everywhere (backend, mobile).
- Don't add heavy dependencies without discussing them.
- Don't invent features beyond the report's requirements without flagging them as scope additions.
- Hardware instructions: give **pictures or diagrams** plus short numbered steps, exact pins and rows, **materials lists**, and beep/voltage **checks with expected values** before power-up.

---

## 13. Commands cheat sheet
```bash
# one-time per clone
git config core.hooksPath .githooks          # enables the no-AI-attribution commit hook
# backend
cd backend && yarn install && cp .env.example .env && yarn dev     # http://localhost:4000/health
# dashboard / website
cd dashboard && yarn install && yarn dev
cd website && yarn install && cp .env.example .env.local && yarn dev
# mobile
cd mobile && flutter pub get && ./run.sh                          # dev run against the laptop's backend
mobile/release.sh [build|install|phone]                            # release APK (deployed backend) → phone
# MQTT broker + logins check (asks for the two tokens)
scripts/mqtt-check.sh
# firmware (Linux; user in dialout group; PATH includes ~/.platformio/penv/bin)
cd firmware && pio run -e 10_reader_online -t upload && pio device monitor -e 10_reader_online
```

---

## 14. Report consistency (Chapters 1–5)
The running list of report changes lives in the claude.ai project as `claude/TapTrace_Report_Update_Log.md` (download a copy into `docs/` if useful). Highlights the report must reflect:
- ESP32, not Raspberry Pi.
- SIM7070G on **2G**, not "4G LTE" or SIM800L.
- PN532 in **I2C** mode with pull-ups.
- NEO-6M on 5 V with an external antenna.
- MH-FMD passive buzzer module.
- Pin table.
- Light meanings.
- Boarding only during an active trip.
- TapTrace unit registration: dashboard page, unit code, one active unit per vehicle, hardware-change warning (a scope addition to the report).
- MQTT via the flespi broker with per-device access tokens (not self-hosted Mosquitto, and not HiveMQ, whose free Serverless plan retires 31 Dec 2026). Chapter 5: a production deployment needs a paid or institution-run broker.
- Carrier NAT, which justifies MQTT.
- Each reader needs a **registered, NIN-linked** SIM with a data plan (NCC rule; a dedicated MTN line was registered 28 Nov 2026).
- Sealing the enclosure (ants got in during field tests).
- Accounts (1 Dec 2026): sign-up is username, email, password; name and matric number are optional profile fields, so MovIO serves non-students too and "student" is unverified. Admin is a flag on a normal account. The `users` table and registration use cases need updating.
- EN capacitor.
- Two-task firmware.
- Measured results in §5.5.

Chapter 5 recommendations include: LTE Cat-1 module, vehicle power + BMS, PCB, active roof antenna, IP54 enclosure, server-side double-tap protection, institution-owned SIMs.

---

## 15. Where things stand (1 Dec 2026)
- [x] Backend REST + Socket.io + Paystack (see the development log for each feature's verification)
- [x] Dashboard, website, mobile (status as in §8; several July branches were noted "not committed". Confirm they're merged before the fresh push)
- [x] **TapTrace hardware bring-up complete:** NFC, GPS (field fix), LEDs/buzzer/button, SIM7070G on MTN 2G, PWRKEY control, EN capacitor, boxed with glands
- [x] Firmware `10_reader_online`: publishes every record over MTN 2G by MQTT (public test broker)
- [x] Phase 0: fresh repo push (30 Nov); deployment prep in code (CORS allow-list, Node 22 pin, graceful shutdown, log fix, CI, Blueprint)
- [x] Deployed (1 Dec): backend on Render (`https://movio-backend-o9ls.onrender.com`; `/health` and database ok, CORS allow-list active), dashboard and website on Vercel and cron-job.org keep-alive (both confirmed by the engineer)
- [x] Android release APK installed on the test phone against the deployed backend (engineer confirmed it worked); helper `mobile/release.sh`
- [ ] Phase 1: flespi. **Done:** broker and two ACL tokens pass `scripts/mqtt-check.sh`; module field limits read. **Pending:** TLS connection test on the SIM7070G (§9.5)
- [ ] TapTrace unit registration (database, `/admin/devices`, dashboard page): committed (`40d901d`), **tested locally on 1 Dec** (throwaway Postgres: schema upgrade run twice, 33 API and rule checks, 13 page checks in headless Firefox; backend and dashboard build and lint). Its tables are now part of `db/schema.sql`; database and deploy not confirmed
- [ ] New account model + profile completion, tap-outside-to-blur, double-back-to-exit fix: committed (`1775fed`; `main` level with `origin/main`), **tested locally on 1 Dec** (throwaway Postgres: reset on the old schema, 79 API checks; backend and website build and lint; dashboard only partly type-checked, never built). Confirm password added afterwards (not committed; mobile analyze + 20 tests). **Database reset and deploy not confirmed; not tried on the phone** (test plan §22)
- [ ] Phase 2: backend MQTT bridge + set `MQTT_*` on Render
- [ ] Phase 3: firmware v11 (backend-decided feedback, fallback, network time, TLS)
- [ ] Phase 4: card enrolment
- [ ] Phase 5: measurements + Chapter 4
- [ ] Manual test plan execution; Chapter 4 write-up

## 16. Open items (don't assume answers)
- **Defence date:** still unconfirmed. It decides how much of Phases 4–5 fits.
- **Supervisor confirmations:** that a bench/desk-level prototype (not an in-vehicle pilot) is acceptable; whether FUTAJEET submission is expected; any report template.
- **Fare:** ₦200 per credit, to be confirmed with the SUG transport desk.
- **Sustainability panel fuel figure:** needs a real number from FUTA's Transport Unit or the driver contact.
- **Database reset + deploy** (`docs/DEPLOYMENT.md` §4.2): confirm `reset.sql` + `schema.sql` were run on Supabase, `JWT_SECRET` rotated, the Render and Vercel deploys of `1775fed` succeeded, a new APK installed and admin re-granted. On the old tables the new backend can't register accounts; while the old backend is still live, anyone can register with `role: "admin"`.
- **flespi TLS on the SIM7070G:** unproven (Phase 1), including server-certificate verification.
- **flespi expiry:** tokens have a 1-year TTL; inactive free accounts are removed after two months. Check both before the defence.
- **Android app ID and signing:** still `com.example.mobile`, release signed with the debug key. Decide both before giving the APK to anyone.
- **Database credentials:** confirm the Supabase password was rotated (advised 1 Dec) and that Render uses the **session pooler (port 5432)**.
- **Post-deploy check:** run `docs/DEPLOYMENT.md` §6, including the dashboard's Fleet Map without CORS errors.
- **Student verification** (later): matric number + FUTA student email. Until then anyone can claim an unused matric number, which website top-up accepts as an identifier.
- **Admin privileges** (later): one `is_admin` flag for now; no screen to grant it.
- **No password reset** exists.
- **HCE phone boarding:** decide whether to drop it from the demo (recommended) or implement the ISO-DEP exchange.
- **Signal survey at the main FUTA bus stops** (MTN 2G, and other networks).
- Whether the GPS kit patch is passive or active (check the underside: flat = passive).

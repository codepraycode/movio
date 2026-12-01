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
3. **Never commit secrets.** `.env*`, `firmware/include/secrets.h`, keys, tokens, passwords, flespi tokens, Paystack keys and Supabase URLs with passwords stay out of git. Check `git status` and the diff before any commit you're asked to make.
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

**MovIO** (Mobility Optimization Via Intelligent Operations) is a smart campus transport system for the **Federal University of Technology, Akure (FUTA), Nigeria**. It began as the engineer's final-year Software Engineering project, **which has been defended and graded (done)**. The submitted report is being polished for the engineer's own final copy (content updates + photos) — `claude/TapTrace_Report_Update_Log.md` lists what to update; it also doubles as evidence for sponsors. **Current goal (from 1 Dec 2026): an investable proof of concept (PoC).** Show, convincingly and honestly, that the idea works end to end (tap on a real reader → cloud → dashboard map + student's phone) and that it is worth funding: a reliable live demo, real measured numbers (tap speed, delivery rate, data use, uptime), real costs per vehicle and per month, and a clear path from PoC to pilot to production. Decisions are judged by "does this make the PoC more convincing or more reliable?" — not production completeness (that is what the funding is for), and not defence deadlines. It replaces FUTA's manual, cash-only, untracked shuttle service with:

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
 flespi MQTT broker (mqtt.flespi.io, EU)
      │  MQTT (mqtts://mqtt.flespi.io:8883)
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
- **Demos (sponsors, FUTA):** use the deployed backend, kept warm; the local backend is the fallback.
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
| Auth | JWT + **`bcryptjs`** (not `bcrypt`, whose native build failed) | Roles: `user`, `driver`, `transport_personnel`. Admin rights are a separate `is_admin` flag; the **super admin** is the account named by `SUPER_ADMIN_EMAIL` |
| Validation / errors | `class-validator` DTOs, `AppError` hierarchy, central error middleware, `{success,message,data}` envelope | |
| Logging | `winston` (+ `morgan`) | |
| Payments | Paystack (test mode), dependency-free wrapper `shared/utils/paystack.ts` | Server-side verification, idempotent crediting |
| Device ↔ backend | **MQTT** via **flespi** (free plan; `mqtt` npm package already in `backend/package.json`) | Chosen 1 Dec 2026. HiveMQ's free Serverless plan no longer appears for new sign-ups (Starter trial needs a card). EMQX Serverless is TLS-only. flespi offers **8883 TLS and 1883 plain on the same broker**, so the SIM7070G TLS test decides the port, not the provider. Self-hosted Mosquitto doesn't fit Render (HTTP only) |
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
- **SIM7070G** on an **AND Technologies BK-7000 V2** breakout, with the "Full Band LTE" flexible strip antenna on the **LTE** u.FL socket. **The LTE antenna must be OUTSIDE the box** (currently standing upright on the outside of a wall; final: outside of the short wall by the SIM board, or an external antenna on a u.FL–SMA pigtail). Inside the box its 2 W bursts reset the ESP32 (§5.5). Never on the lid (PN532 tap area) and never under the box. The **GPS** u.FL socket is unused (receive-only; safe empty). Micro-SIM in a hinged OPEN/LOCK holder: it must be slid to **LOCK**.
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
| EN (reset) | **EN → 100 µF → GND** | Electrolytic, + leg to EN. Lets it start unattended on a power bank (0.1 µF wasn't enough). **Side effect:** EN now rises slowly (~1 s), so the default auto-reset misses programming mode ("Failed to connect to ESP32: No serial data received"). Fixed by `firmware/esptool.cfg` (`custom_reset_sequence = D0\|R1\|W0.3\|D1\|R0\|W2.0\|D0`, holds BOOT low for 2 s); keep it committed |

### 5.3 Power
- **Breadboard rails:** left = **3.3 V** (ESP32 regulator) for the PN532 and buzzer; right = **5 V** (ESP32 V5 = USB 5 V) for the GPS. **The NEO-6M needs 5 V**: on 3.3 V its onboard regulator browned out and it rebooted in a loop.
- **ESP32 and SIM board need SEPARATE 5 V sources** (observed 1 Dec 2026). Both on one power bank (33,000 mAh, 5 V 3 A outputs): the ESP32 restarted when the SIM board was plugged in, and again once the module started sending data, after which the module was found switched off. On separate sources (ESP32 on the laptop, SIM on the power bank) everything works. Bench/defence: two power banks, or a power bank + wall charger. On the shared bank the SIM board's own power LED dimmed and went out once it started sending data, which points at the bank's output protection. The ESP32 restarts seen at the same time were mostly the antenna problem in §5.5 (the brownout counter stayed at 0).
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
- **RF interference, found and fixed (1 Dec 2026):** with the LTE antenna **inside** the box (~10 cm from the jumpers), the ESP32 had bursts of `POWERON_RESET` starting exactly at "opening data session", plus `PN532 not answering`; brownouts: 0. The 900 MHz bursts are picked up by the jumper wires and the EN-capacitor wire. With the antenna **outside**, registration and the data session opened twice with no resets. Still to confirm during sustained publishing. PWRKEY safety: firmware now drives G25 LOW as the first line of setup() (floating window < ~0.5 s, below the ~1 s toggle time); the **10 kΩ base–emitter resistor is deferred to the soldered build** (engineer chose not to reopen the box, 1 Dec 2026).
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
  | `03n_nfc_lab` | NFC lab: PN532 alone. Prints each card ARRIVE (read time) and LEAVE (dwell, hit rate), poll speed every 10 s; green LED stays on while a card is in range (sweet-spot finder). Live tuning: `r` retries, `t` read timeout, `k` I2C kHz, `w` I2C timeout, `g` receiver gain 0-7 (CIU_RFCfg), `?` status |
  | `04_gps_raw` | Raw NMEA stream (checks GPS wiring and data) |
  | `05_gps_fix` | Fix + satellites in view / used / HDOP on serial |
  | `05q_gps_quiet` | ESP32 in deep sleep; watch the GPS's own LED (noise-free test) |
  | `05f_gps_field` | Field test: **sounds only on fix** (3 long beeps at first fix, 2 quick every 30 s); white LED = most satellites seen; green = fix (slow blink = had a fix); our red = no GPS data. Saves a summary to flash: plug in and read `PREVIOUS RUN` within 5 min |
  | `06_outputs` | LEDs / buzzer / button test (`g r s b a`) |
  | `07_reader_core` | Offline reader: NFC + GPS + LEDs + button, CSV on serial |
  | `09_sim_bridge` | Plain serial↔modem bridge |
  | `09b_sim_probe` | Bridge at **9600** + `?` (baud × polarity probe), `!` (invert TX), `#` (next baud), `~` (PWRKEY pulse); special keys only **alone at the start of a line** |
  | `10_reader_online` | **Current main firmware.** Reader core + FreeRTOS **modem task** on core 0 (PWRKEY on, register, data, MQTT, publish queue of 40, auto-reconnect). At start-up prints `[BOOT] last restart: … \| starts \| brownouts` (kept in flash; 3 slow red flashes if the last restart was a brownout; hold the trip button at power-on to clear). Waits up to 12 s for `AT` before pulsing PWRKEY (PWRKEY toggles). Todo for v11: registration wait 60 s → ~120 s (a freshly powered module once needed longer) |
  | `11_reader_queue` | **Naive reader (agreed 1 Dec 2026): "let the tap tap, let the trace trace".** No allowed list, no trip gating, no verdicts on the reader. Each card ARRIVAL (several cards tracked at once) goes into the send queue unless that UID is already waiting there. Feedback answers only "is this card in the queue?": **green + fast double beep = yes** (just added or already waiting), **red + long beep = could not be added** (queue full). Record `TAP,uid,trip(0/1),lat,lng,sats,uptime_ms`; the UID leaves the pending list when its record is actually sent. Trip button: 1 beep start, 3 beeps end. Broker: `broker.emqx.io` (temporary). **Never waits:** sounds are played by a 5 ms timer on the buzzer PWM (LEDC channel 2, 100 % duty = silent) and lights go off on a timer, so cards keep being read during feedback. NFC check ~17–21 ms (~59/s) after the PN532 I2C library fix (2 ms settle wait). A card counts as lifted after 3 missed checks and 150 ms |
  | `08_battery_monitor` | Vehicle-version placeholder |
- **Record format today** (CSV, `10_reader_online`): `EVENT,uid,allowed,lat,lng,sats,uptime_ms` with `BOARDING`, `TAP_NO_TRIP`, `TRIP_START`, `LOCATION` (every 5 s, fixed schedule), `TRIP_END`; `NOFIX` when no position. **One event per physical tap:** a card is reported when it *arrives*, then treated as present until missed for 3 polls in a row (~0.3 s); any later arrival, even the same card, is a new event. The reader does **no** time-based de-duplication (decided 1 Dec 2026: what a re-tap means is the backend's job). The **allowed list is hard-coded** (`C137606A`, `61F3FFB0`) until the backend decides (§9).
- **Bench card UIDs** (uppercase hex, no separators, the exact format the backend must store): `C137606A`, `61F3FFB0`, `42C7D605` (4-byte MIFARE Classic), `0E7B322318FE24` (7-byte).
- **Bench rules:**
  - After uploading anything that uses the PN532, **unplug USB for 10 s** so the PN532 fully resets.
  - Beep (continuity) tests only with **power off**.
  - Never rest boards on metal.
  - Switch the SIM module on (green LED blinking) before any UART test.
  - SIM network LED: ~1 blink/s = searching; 1 per 3 s = registered; fast = data session open.
- **Secrets:** when the flespi token is added, put them in `firmware/include/secrets.h` (gitignored) with a committed `secrets.example.h`. Never hard-code passwords in `src/`.
- **Architecture going forward:** keep the two-task split. NFC + lights + buzzer + button stay on core 1 and must never wait on the network; the modem task owns UART1.

---

## 7. Backend (`backend/`)

### 7.1 Structure
- `src/server.ts` (HTTP + Socket.io)
- `src/app.ts` (routes)
- `src/config/` (env, db pool with a 5 s connect timeout, security)
- `src/shared/` (middlewares, errors, sockets, utils: jwt, logger, paystack, health)
- `src/features/<feature>/` with `*.routes.ts → *.controller.ts → *.service.ts → *.model.ts` (+ `*.types.ts`, `*.socket.ts`)
- Features: `admins, auth, boarding, complaints, reports, routes, tracking, trips, users, vehicles, wallet`
- **Planned:** `taptrace` (§9)

### 7.2 Endpoints (prefix `/api/v1`)
| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` (no prefix) | — | DB `SELECT 1`, latency, uptime; 503 if the DB is down |
| POST | `/auth/register`, `/auth/login` | — | Students self-register; any role logs in |
| POST | `/boarding/authenticate` | **open (TODO: device auth)** | `{uid, trip_id, latitude?, longitude?}` → **tap-in** (−1 credit, transaction) / **tap-out** (toggle) / refused (`unrecognized_or_inactive_card`, `insufficient_credits`) |
| GET | `/boarding/my-trips` | student | Own boarding history |
| POST | `/tracking/update` | **open (TODO: device auth)** | GPS point for a trip |
| GET | `/tracking/active` | any JWT | Active trips + last position + occupancy |
| GET | `/tracking/public/active` | — | Same, without driver names (website) |
| POST | `/trips/start`, `/trips/:id/end` | driver | One active trip per vehicle; only the starter can end |
| GET | `/wallet`, `/wallet/transactions` | JWT | Own wallet |
| POST | `/wallet/topup-cash` | transport_personnel | Cash top-up |
| POST | `/wallet/topup-app/initiate`, `/verify` | — | Paystack top-up by matric/email (returns only a first name) |
| POST | `/complaints`, `/complaints/public` | student / — | Complaints; guest complaints and account-deletion requests |
| GET/PATCH | `/admin/complaints[/:id]` | admin | |
| GET | `/admin/reports/ridership?groupBy=route\|vehicle\|day` | admin | |
| GET/POST/PATCH | `/admin/vehicles[/:id]`, `/admin/vehicles/:id/assign-driver` | admin | Vehicle CRUD (deactivate, no delete), assigned driver |
| GET/POST/PATCH | `/admin/routes[/:id]`; GET `/routes` | admin / JWT | Routes with JSONB stops |
| GET | `/admin/users?role=`, `/admin/trips` | admin | |
| GET/POST/DELETE | `/admin/admins[/:id]` | **super admin** | List admins; `{email}` gives an existing account dashboard access; delete removes the right, not the account. Admin routes check the database as well as the token, so removal is immediate |
| GET | `/admin/devices` | admin | TapTrace units: `pending`, `registered`, `removed`. No POST: a unit adds itself over MQTT (§9) |
| POST / PATCH / DELETE | `/admin/devices/:id/register`, `/admin/devices/:id` | admin | Register `{vehicle_id?, sim_number?}`; edit a registered unit; remove (row kept for trip history) |
| POST | `/admin/devices/:id/accept-hardware` | admin | Confirm a changed board, modem or SIM on a registered unit |

**There is no endpoint to link an NFC card to a student yet.** Credentials are only created by `db/seed.sql` and the deprecated simulator scripts (§10 Phase 4).

### 7.3 Socket.io events (server → clients)
- `location:update` (a GPS row)
- `trip:started` (same row shape as `/tracking/active`)
- `trip:ended` `{trip_id}`
- `trip:passengers` `{trip_id, passenger_count, action, student_name}`

Sockets are **not** required to authenticate yet (known limitation).

### 7.4 Data model highlights (`db/schema.sql` is the source of truth, applied by hand)
- `users`, `nfc_credentials(nfc_uid UNIQUE, credential_type mifare_card|hce_phone, is_active)`
- `vehicles(assigned_driver_id)`, `routes(stops JSONB)`
- `taptrace_devices(device_id, device_code, status pending|registered|removed, vehicle_id, sim_number, firmware_version, last_seen, first_seen_at, registered_at, hardware IDs)`; one `registered` unit per vehicle. Databases older than 1 Dec 2026 need `db/migrations/2026-12-01_taptrace_registration.sql`
- `trips(device_id, status)`, `location_updates`
- `transit_wallets`, `credit_transactions`
- `boarding_events(alighted_at NULL while aboard)`
- `complaints(category, contact_*)`
- Enums are `VARCHAR` + `CHECK`, not native Postgres enums.

### 7.5 Dev scripts (from `backend/`)
- `yarn trips list|vehicles|drivers|start|end|end-all` (operator backdoor)
- `yarn admin list|add <email>|remove <email>|sync` (admins and the super admin, `docs/DEPLOYMENT.md` §4.8)
- **Deprecated (1 Dec 2026):** `yarn simulate`, `yarn simulate:tap`, `yarn simulate:device`. A real TapTrace unit exists, so **don't maintain them or write new simulators**.

### 7.6 Env (`backend/.env.example`)
- `PORT`, `DATABASE_URL`, `PGSSL`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` (12+ characters), `SUPER_ADMIN_USERNAME` (optional): created or updated at every start; env wins
- `MQTT_BROKER_URL` (`mqtts://mqtt.flespi.io:8883`; empty = bridge off), `MQTT_USERNAME` (the `movio-backend` flespi token), `MQTT_PASSWORD` (empty)
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `FARE_NAIRA` (default 200, still to be confirmed with the SUG)
- `CORS_ORIGINS` (comma-separated; required in production)

---

## 8. Clients (status as of July 2026; see the development log for details)
- **Dashboard** (`dashboard/src/pages`): Login, Overview (Fleet Map: polling + `location:update` socket), TripMonitoring (`count/capacity`), Vehicles, Devices (TapTrace Units: waiting / registered / removed), Routes, DriverAssignment, Complaints, RidershipReport, Sustainability (fuel per trip is an **admin-entered estimate**, labelled as such, until a real figure arrives).
- **Website:** landing (honest Live/Coming badges, SDG section), survey, waitlist, live map, `/topup` (Paystack), `/complaint`, `/delete-account`, privacy, terms.
- **Mobile** (`mobile/lib/features`): splash, onboarding, auth (secure storage, session-expiry handling), home, live map (sockets), wallet + credit history, my trips, complaints, routes, profile, legal, help, connectivity banner, NFC/HCE capability check (`nfc_setup_screen.dart`).
  - The NFC screen **only detects** capability. Tapping happens on TapTrace.
  - **HCE phone boarding isn't supported by the firmware:** phones present a random UID, and reading their token needs an ISO-DEP exchange the firmware doesn't do. Cards are the defence path.

---

## 9. TapTrace ↔ backend integration (IN PROGRESS: registration only)

**Status (1 Dec 2026):** the backend MQTT bridge handles **`status` only** (unit registration). Boarding, location and trip messages are not handled yet. **The firmware sends no `status` and still publishes CSV to a public test broker**, so the real unit can't appear in the dashboard yet.

### 9.1 Decisions agreed
- **The backend decides green/red**, using the existing `authenticateBoarding()` (credits, tap-in/out). The reader shows the result.
- **TapTrace never stops anyone (agreed 1 Dec 2026).** Its beep/light is only a signal for the person in charge (driver or conductor), who may choose to rely on it. Passengers with the app get their boarding result **on their phone, immediately**: the backend must push each tap's outcome to that student (e.g. a per-student Socket.io room / event such as `boarding:result`, plus the existing history endpoints). Phone users don't depend on the reader's feedback at all.
- **Responsibility split (agreed 1 Dec 2026):** the reader reports every physical tap in real time (one event per card arrival); the **backend owns all tap semantics**: double-charge protection, what a quick re-tap of the same card on the same trip means (ignore vs tap-out), any minimum gap. Needed in the bridge because `authenticateBoarding()` toggles: an accidental quick re-tap would otherwise alight the student. Rule to decide in Phase 2 (e.g. a re-tap within N seconds of tap-in is ignored and answered with the same result). Note: a card left resting on the reader can be re-queued about once per send (~1 s) once the network is up; the bridge must treat repeat taps of the same card in quick succession as one (engineer's decision: resting cards are not a real-use case, so the reader is not changed for it).
- **Local fallback:** if no reply arrives within **~3 s**, the reader decides from a cached allowed list and marks the record `offline:true`. The backend processes it when it arrives (Chapter 3's "degraded offline mode").
- **Trip start/stop** comes from the reader's button. The backend maps **device → vehicle → that vehicle's `assigned_driver_id`** and calls the existing trip service. No driver JWT is involved. The report's "driver taps a personal card to start a shift" is a possible later enhancement.
- **Device identity = one flespi ACL token per reader** (sent as the MQTT username), allowed only on its own topics **+ the topic**. This closes the "device endpoints are open" TODO for the MQTT path.
- **Timestamps:** the reader stamps records with **network time** (the module receives it, `*PSUTTZ` / `AT+CCLK?`). The backend uses the device time when sane, so queued offline records keep their real time.
- **Registration (agreed 1 Dec 2026): the unit reaches us first.** Its first `status` creates a `pending` row; an admin **registers** it (optionally on a vehicle) or **removes** it. Only `registered` units may work, so every future bridge handler must check this. A removed unit stays removed when it calls again, until an admin registers it again. The code is read from the **topic** (which the token's ACL controls), never from the payload; so only units we gave a token can appear. Removing does not delete the flespi token (by hand).
- **No simulators** (agreed 1 Dec 2026): test with the real unit. The HTTP device endpoints (`/boarding/authenticate`, `/tracking/update`) are open and only the deprecated simulators called them: close or remove them (security).

### 9.2 Proposed contract (finalise in Phase 2; JSON, compact)
- Topics: `movio/taptrace/<device_code>/boarding | location | trip | status`. The reply topic is `movio/taptrace/<device_code>/reply` (the device subscribes).
- `status` (**built**; send on every connect and then periodically): `{"id":"…","mac":"…","imei":"…","iccid":"…","fw":"…"}`, every field optional. Reply: `{"id":"…","result":"waiting"|"registered"|"removed"}`; the same reply without `id` is pushed when an admin registers or removes the unit.
- `boarding`: `{"uid":"C137606A","lat":7.2884,"lng":5.1505,"ts":1796070000,"seq":42,"offline":false}`
- `location`: `{"lat":…,"lng":…,"sats":10,"hdop":0.9,"ts":…}`
- `trip`: `{"action":"start"|"end","ts":…}`
- `reply`: `{"seq":42,"result":"tap_in"|"tap_out"|"refused","reason":"insufficient_credits","name":"Ada O."}`
- QoS 1 (flespi supports QoS 0 and 1 only, so never use QoS 2). The backend subscribes with a **persistent session** (`clean: false`, fixed client ID) so messages wait at the broker while it restarts; flespi keeps a persistent session's messages for up to 10 days (100 MB on the free plan).

### 9.3 Backend bridge (`backend/src/features/taptrace/`)
Built: connect, persistent session, `status` → registration, reply, off when `MQTT_BROKER_URL` is empty. **Set `MQTT_*` on one running backend only** (shared client ID `movio-backend`). Remaining:
- Widen the subscription to `movio/taptrace/+/+` and validate the other payloads.
- Look up `taptrace_devices` and the active trip for the device's vehicle; update `last_seen`.
- Call the boarding, tracking and trip services, **reuse the existing socket emitters**, and publish replies.

### 9.4 Latency budget (target: tap → result in under 2 s)
2G round trips measured 236–449 ms. Broker ↔ backend ↔ database in Frankfurt should take tens of milliseconds. **Measure end to end** (Phase 5). If it's over 2 s, collapse the boarding queries into one SQL call.

### 9.5 flespi broker + SIM7070G TLS (Phase 1: retire this risk first)
**Broker:** `mqtt.flespi.io`, port **8883 (TLS)** or **1883 (plain)**. Login = a flespi **token as the MQTT username**, empty password. Free plan: 50 active MQTT sessions, 20,000 messages/min, 100 MB persistent-session storage, max 100 tokens. **Free accounts are deleted after 60 days of inactivity** (the always-on backend connection prevents this; don't let the project sit unused for two months).

**Tokens** (flespi panel → Tokens; type **ACL**; everything not listed is denied). Every token must have an expiry. Use a **TTL counted from last use** (e.g. 1 year), so a token in daily use never expires:
| Token | Publish | Subscribe |
| --- | --- | --- |
| `movio-backend` | `movio/taptrace/+/reply` | `movio/taptrace/+/boarding`, `…/location`, `…/trip`, `…/status` |
| `taptrace-<n>` (one per reader) | `movio/taptrace/<device_id>/boarding,location,trip,status` | `movio/taptrace/<device_id>/reply` |
Topics under `flespi/` are reserved. `<device_id>` in this table = the reader's `taptrace_devices.device_code` (e.g. `taptrace-01`).

**Hand test** (procedure in `.plan/phase1-flespi.md`; record the results in the report log):
- **A:** port 1883 with the token (proves the account, token and ACL).
- **B:** port 8883 TLS 1.2 + SNI `mqtt.flespi.io`, **no certificate check**.
- **C:** 8883 with the CA certificate checked (needs the module clock set).

**Decision rule:**
- C passes: TLS with verification.
- Only B passes: TLS without verification, recorded as a limitation.
- Only A passes: port 1883 with **HMAC-signed payloads** for the demo, recorded honestly as a limitation (the token crosses MTN in plain text).

Whatever the result, the backend always uses **8883 TLS** (Node handles it without trouble).

---

## 10. Roadmap (phases agreed 30 Nov 2026)
| Phase | Work | Proves |
| --- | --- | --- |
| 0 | Fresh repo push (with `firmware/`); this `CLAUDE.md`; deployment prep (CORS env, Node pin, migration) | Clean base |
| 1 | flespi account + 2 ACL tokens (`movio-backend`, `taptrace-01`); SIM7070G hand test A/B/C (§9.5) | Which port and security level TapTrace uses |
| 2 | Backend `taptrace` bridge + register device row + deploy to Render + keep-alive ping | Reader → backend → dashboard |
| 3 | Firmware v11: JSON + reply topic + backend-decided feedback + 3 s fallback + network time + TLS + `secrets.h` | The real tap flow |
| 4 | Card enrolment: admin/transport-desk endpoint + dashboard page; reader "enrol mode" that publishes a tapped UID for the form | Real students, real cards |
| 5 | Measure tap latency, location latency and data usage; tune; fill in Chapter 4 | Report numbers |
| 6 | Per-student result push to the app (`boarding:result`); optional phone tapping (HCE) | Phone users see their status instantly |
| 7 | Pilot package: hardware v2 (soldered board, LTE Cat-1 module, vehicle 12/24 V supply, antenna outside), cost per vehicle (BOM), operating cost per month, one-page proposal using the survey data and SDGs | Something a sponsor can say yes to |
| Finishing | LEDs through the lid next to the tap spot; second GND wire; seal unused holes; soldered board | Pilot-ready box |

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
cd mobile && flutter pub get && flutter run --dart-define=API_BASE_URL=http://<LAN-IP>:4000/api/v1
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
- MQTT via the flespi cloud broker (not self-hosted Mosquitto); why HiveMQ was dropped; the TLS result from Phase 1.
- Device registration: a unit announces itself and works only after an admin registers it; admins can remove it.
- Carrier NAT, which justifies MQTT.
- Each reader needs a **registered, NIN-linked** SIM with a data plan (NCC rule; a dedicated MTN line was registered 28 Nov 2026).
- Sealing the enclosure (ants got in during field tests).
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
- [ ] First Render deploy + Vercel projects + keep-alive (follow `docs/DEPLOYMENT.md` §4)
- [ ] Phase 1: flespi account + tokens + SIM7070G hand test (A/B/C)
- [ ] Phase 2: backend MQTT bridge + Render deployment + keep-alive
- [ ] Phase 3: firmware v11 (backend-decided feedback, fallback, network time, TLS)
- [ ] Phase 4: card enrolment
- [ ] Phase 5: measurements + Chapter 4
- [ ] Manual test plan execution; Chapter 4 write-up
- [ ] Super admin from env + Admins page + `yarn admin` (1 Dec): tested locally (throwaway Postgres, headless browser); **not committed or deployed**. Needs `SUPER_ADMIN_*` set on Render
- [ ] TapTrace self-registration (1 Dec): backend `status` bridge + dashboard page, in the `main` checkout. Tested locally (temporary Postgres + Mosquitto, headless Chromium); **not committed or deployed**. Before pushing: run the migration in Supabase. Conflicts expected with `feat/ui-refresh` (`Devices.tsx`, `api.ts`)
- [ ] Simulators marked deprecated (1 Dec), same change

## 16. Open items (don't assume answers)
- **Firmware must announce itself:** connect to flespi with its token, publish `status`, subscribe to `reply`. Until then no real unit appears under TapTrace Units. Depends on the SIM7070G TLS test (Phase 1).
- **Adoption path:** who could adopt or fund it (FUTA Transport Unit / Works, SUG, shuttle owners' association, alumni, grant programmes) — not yet approached. A pilot needs: one vehicle + owner/driver agreement, the transport desk for card issuing and cash top-up, and an operating budget (SIMs + data, cards, hosting beyond free tiers).
- **Phone tapping (HCE):** decide whether to build it (firmware ISO-DEP exchange + Android HostApduService in Kotlin + backend phone tokens). More valuable now that real users are the goal, but only for phones that support card emulation.
- **Fare:** ₦200 per credit, to be confirmed with the SUG transport desk.
- **Sustainability panel fuel figure:** needs a real number from FUTA's Transport Unit or the driver contact.
- **TLS on the SIM7070G against flespi:** unproven (Phase 1). Also unknown: whether `AT+SMCONF="USERNAME"` accepts the 64-character token.
- **HCE phone boarding:** decide whether to drop it from the demo (recommended) or implement the ISO-DEP exchange.
- **Signal survey at the main FUTA bus stops** (MTN 2G, and other networks).
- Whether the GPS kit patch is passive or active (check the underside: flat = passive).

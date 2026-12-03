# CLAUDE.md — MovIO / TapTrace

**This file is the single source of truth for this repository.** It is read automatically at the start of every Claude Code session, and `AGENTS.md` points here for other tools. Everything in it is binding: follow the rules as rules, not suggestions.

- Last full rewrite: **30 November 2026**, after the TapTrace hardware bring-up was completed.
- The detailed per-feature log from July 2026 (what was built, how it was verified) is archived in `docs/internal/DEVELOPMENT_LOG_2026-07.md`. Its hardware and deployment status lines are out of date; where it disagrees with this file, **this file wins**.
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
- An **admin dashboard** with five modules: **Control Room** (live map, trips, routes, complaints), **Fleet** (TapTrace units, vehicles, drivers), **Analytics** (operations and finance), **Sustainability**, and **Settings**.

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
  backend/     Node.js + Express + TypeScript API: REST, Socket.io, MQTT bridge to TapTrace
  dashboard/   React + Vite admin dashboard (Vercel)
  website/     React + Vite public site: landing, survey, waitlist, live map, top-up (Vercel)
  mobile/      Flutter student app (Android only; APK sideloaded)
  firmware/    ESP32 TapTrace firmware (PlatformIO); one environment per bench-test stage
  docs/        Public docs (ARCHITECTURE, HARDWARE, API, DEPLOYMENT, DESIGN_SYSTEM, test plan, legal);
               docs/internal/ = working notes (project brief, design brief, dev log, readiness, plans)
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
| Dashboard | React + Vite + Tailwind, Leaflet/OSM, `recharts`, `lucide-react`, IBM Plex fonts | Look: `docs/DESIGN_SYSTEM.md`; screen guidance: `docs/internal/admin_design_brief.md` |
| Website | React 19 + Vite (Rolldown, React Compiler) + Tailwind v4, Supabase-direct for survey/waitlist only | Same Supabase project as the backend. IBM Plex self-hosted; look: `docs/DESIGN_SYSTEM.md` |
| Mobile | Flutter, Android only; `flutter_map`, `flutter_nfc_kit`, `geolocator`, `connectivity_plus`, `flutter_secure_storage` | Look: `docs/DESIGN_SYSTEM.md`, shared with the web apps (primary `#0F7A52`; the gradient only inside the mark) |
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

### 5.4 Behaviour on the bench (firmware `fw10_reader`)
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
- **Environments:** bench stages keep their stage number (`01_…`–`09b_…`); **reader firmwares are named `fwNN_reader`** (NN = firmware version: `fw10_reader`, `fw11_reader`, `fw12_reader`, renamed 3 Dec 2026 from `10_reader_online`, `11_reader_queue`, `12_reader_cloud`).
  | Env | Purpose |
  | --- | --- |
  | `01_board_check` | Chip info, serial sanity |
  | `02_i2c_scanner` | Finds the PN532 at 0x24 |
  | `03_pn532_uid` | Card UID reader with bus recovery; prints read-cycle time |
  | `03n_nfc_lab` | NFC lab: PN532 alone. Prints each card ARRIVE (read time) and LEAVE (dwell, hit rate), poll speed every 10 s; green LED stays on while a card is in range (sweet-spot finder). Live tuning: `r` retries, `t` read timeout, `k` I2C kHz, `w` I2C timeout, `g` receiver gain 0-7 (CIU_RFCfg), `?` status |
  | `04_gps_raw` | Raw NMEA stream (checks GPS wiring and data) |
  | `04w_gps_wiggle` | GPS power wiggle test: red + one long beep = the GPS restarted (power dipped), red blinking + 3 beeps = no GPS data for 2 s, short green blink per position report = healthy. Wiggle one wire at a time with a plastic stick. Firmware 12's fault watch is built on it |
  | `05_gps_fix` | Fix + satellites in view / used / HDOP on serial |
  | `05q_gps_quiet` | ESP32 in deep sleep; watch the GPS's own LED (noise-free test) |
  | `05f_gps_field` | Field test: **normal-pitch sounds only on fix** (3 long beeps at first fix, 2 quick every 30 s); white LED = most satellites seen; green = fix (slow blink = had a fix); our red = no GPS data. **Power alarms, low-pitched (1 kHz):** GPS restarted mid-run ("u-blox" banner) = red 3 s + one long low beep; no GPS data for 3 s = three short low beeps; the ESP32 started from a brownout = three long low beeps at start-up. Saves a summary to flash (incl. GPS restarts and data losses): plug in and read `PREVIOUS RUN` within 5 min. Firmware 12's remote `gps` check mirrors it |
  | `06_outputs` | LEDs / buzzer / button test (`g r s b a`) |
  | `07_reader_core` | Offline reader: NFC + GPS + LEDs + button, CSV on serial |
  | `09_sim_bridge` | Plain serial↔modem bridge |
  | `09b_sim_probe` | Bridge at **9600** + `?` (baud × polarity probe), `!` (invert TX), `#` (next baud), `~` (PWRKEY pulse); special keys only **alone at the start of a line** |
  | `fw10_reader` | **Current main firmware.** Reader core + FreeRTOS **modem task** on core 0 (PWRKEY on, register, data, MQTT, publish queue of 40, auto-reconnect). At start-up prints `[BOOT] last restart: … \| starts \| brownouts` (kept in flash; 3 slow red flashes if the last restart was a brownout; hold the trip button at power-on to clear). Waits up to 12 s for `AT` before pulsing PWRKEY (PWRKEY toggles). Todo for v11: registration wait 60 s → ~120 s (a freshly powered module once needed longer) |
  | `fw11_reader` | **Naive reader (agreed 1 Dec 2026): "let the tap tap, let the trace trace".** No allowed list, no trip gating, no verdicts on the reader. Each card ARRIVAL (several cards tracked at once) goes into the send queue unless that UID is already waiting there. Feedback answers only "is this card in the queue?": **green + fast double beep = yes** (just added or already waiting), **red + long beep = could not be added** (queue full). Record `TAP,uid,trip(0/1),lat,lng,sats,uptime_ms`; the UID leaves the pending list when its record is actually sent. Trip button: 1 beep start, 3 beeps end. Broker: **flespi** on 1883 via `secrets.h` (v11.1); topics `movio/taptrace/<code>/events` + `/status` (§9.2). **Never waits:** sounds are played by a 5 ms timer on the buzzer PWM (LEDC channel 2, 100 % duty = silent) and lights go off on a timer, so cards keep being read during feedback. NFC check ~17–21 ms (~59/s) after the PN532 I2C library fix (2 ms settle wait). A card counts as lifted after 3 missed checks and **400 ms**. Start-up self-tuning picks the fastest working PN532/I2C settings but keeps **passive-activation retries ≥ 2** (with 0 or 1 a card lying on the lid was detected on only ~2 % of checks). Self-healing: two checks over 300 ms in a row restart the PN532. **Engineer-confirmed working on the bench, 1 Dec 2026** (on `broker.emqx.io`, before the flespi change) |
  | `fw12_reader` | **Firmware 12 (finish-line plan §3), F1–F3 written 3 Dec 2026, compiled, not yet run on the board.** 11.1 split into `main`, `nfc`, `feedback`, `records`, `modem`, `registration` files (same behaviour, F1). F2: after MQTT connect it subscribes to `<code>/config` and `<code>/cmd` (QoS 1), **then** sends `status`; `+SMSUB:` lines are caught wherever they appear and never mixed into a command's answer (a payload containing "OK" or an IMEI read). F3: `config` parsed with ArduinoJson 7, saved in Preferences `cfg` only when it changes; never received = `waiting`. **Out of service (waiting/removed):** taps and the trip button give red + long beep, nothing is queued, white LED two short blinks every 2 s; leaving `registered` ends a running trip on the reader without sending `TRIP_END`. **Registered but not ready:** the button gives red + long beep and starts no trip; taps are still sent. `loc_s` sets the location interval (5–300 s). **F4 (written 3 Dec, compiled, not run):** `maintenance.*`. `health` JSON every 60 s and right after connect (QoS 0; `csq` read every 30 s by the modem task; `hdop` left out until the GPS has one; `mode` gps/nfc/normal). `cmd` → `diag` (QoS 0, after waiting records, at most 1 line/s, 12-line queue, drops counted in `status`): `status`, `gps [min]` (05f lights and sounds), `nfc [min]` (03n ARRIVE/LEAVE with dwell and hit rate), `test`, `retune` (table to the console), `enrol [min]` (cards sent as `CARD`), `set loc <s>`, `stop`, `restart` (waits until the ok and the queue are sent, 30 s at most). Checks refused during a trip (`err trip running`) or while another runs (`err busy <mode>`); `enrol` also refused out of service. **Starting a trip ends a running check.** In a GPS/NFC check taps are read but not sent. **Fault watch (`watch.*`, 3 Dec, compiled, not run):** the `04w_gps_wiggle` idea for every part, always on; counts in the `status` line. GPS: restart (its "u-blox ag" banner after start-up) and no data for 3 s. PN532: stalled, not answering, restarted. Modem: restarted or found off, and every connection drop (`back online after N s offline: <why>`). Alarms are **low-pitched (1 kHz)**, never mistaken for the 2.7 kHz normal sounds: a `gps` check alarms for the GPS as `05f_gps_field` (one long low beep + red 3 s = restarted, three short low beeps = data lost), an `nfc` check for the PN532 (long low beep + red 1 s), and a modem restart gives the long low beep in **any** check (engineer's decision, 3 Dec 2026: it has no check of its own). Modem lines always use the id `-`. **The `gps` check follows `05f_gps_field` and stays a fix check:** start line names the ESP32's last restart reason (brownout warned); the 10 s line is `in view N, used N, fix … | data N reports, N bad in 10 s[; since start-up N GPS restarts, N data losses]` (fix result first, the GPS's own health after it as the likely reason for no fix); when it ends (time up, stop, trip start) it sends 05f's run summary as `RESULT` lines (first fix in the check or already fixed, most in view/used, best HDOP, position, GPS restarts / data losses during the check). The `test` check also plays the low alarm. Dashboard guide: **Fleet › a unit › Checks › What each check does** (`/fleet/checks-guide`, `pages/ChecksGuide.tsx`; its console examples are copied from the firmware strings, keep them in step). `fw` = `12.1` (12.0 = F1–F4 as first benched on 3 Dec; 12.1 adds the fault watch and the 05f-style GPS check). `fw11_reader` is untouched (fallback) |
  | `08_battery_monitor` | Vehicle-version placeholder |
- **Record format today** (CSV, `fw10_reader`): `EVENT,uid,allowed,lat,lng,sats,uptime_ms` with `BOARDING`, `TAP_NO_TRIP`, `TRIP_START`, `LOCATION` (every 5 s, fixed schedule), `TRIP_END`; `NOFIX` when no position. **One event per physical tap:** a card is reported when it *arrives*, then treated as present until missed for 3 polls in a row (~0.3 s); any later arrival, even the same card, is a new event. The reader does **no** time-based de-duplication (decided 1 Dec 2026: what a re-tap means is the backend's job). The **allowed list is hard-coded** (`C137606A`, `61F3FFB0`) until the backend decides (§9).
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
- Features: `admins, auth, boarding, complaints, reports, routes, taptrace, tracking, trips, users, vehicles, wallet`
- `taptrace` holds unit registration (`devices.*`) and the MQTT bridge (`bridge.ts`, `bridge.types.ts`; §9.3)

### 7.2 Endpoints (prefix `/api/v1`)
| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` (no prefix) | — | DB `SELECT 1`, latency, uptime; 503 if the DB is down |
| POST | `/auth/register`, `/auth/login` | — | Register takes `username`, `email`, `password` only (every account gets a wallet); login by email. Username rules: `shared/utils/username.ts` |
| GET/PATCH | `/users/me` | JWT | Own profile; PATCH sets `full_name`, `matric_no`, `phone` (all optional, `""` clears). `matric_no` can't contain `@` or be another account's username |
| POST | `/boarding/authenticate` | **`x-device-key` = `DEVICE_API_KEY`** (unset: open in development, 401 in production; TODO: one shared key, not one per unit) | `{uid, trip_id, latitude?, longitude?}` → **tap-in** (−1 credit, transaction) / **tap-out** (toggle) / refused (`unrecognized_or_inactive_card`, `insufficient_credits`) |
| GET | `/boarding/my-trips` | JWT | Own boarding history |
| POST | `/tracking/update` | **`x-device-key`**, same rule | GPS point for a trip |
| GET | `/tracking/active` | any JWT | Active trips + last position + occupancy + `route_id` (clients match it to a route's line from `GET /routes`) |
| GET | `/tracking/public/active` | — | Same, without driver names (website) |
| POST | `/trips/start`, `/trips/:id/end` | driver | One active trip per vehicle; only the starter can end |
| GET | `/wallet`, `/wallet/transactions` | JWT | Own wallet |
| POST | `/wallet/topup-cash` | transport_personnel | Cash top-up |
| POST | `/wallet/topup-app/initiate`, `/verify` | — | **Whole credits only** (charged `credits × fare`; the response says the amount). Paystack top-up by username, matric or email (returns only a short name). `initiate` takes `{identifier, amount_naira, payer_email}`; Paystack gets the **payer's** email, never the account's. `@name` matches username only; other text with `@` email only; anything else username or matric; two matches = 409. `initiate` is rate limited per visitor: 10 refused (4xx) and 60 total per 15 min (429) |
| POST | `/complaints`, `/complaints/public` | JWT / — | Complaints; guest complaints and account-deletion requests |
| GET/PATCH | `/admin/complaints[/:id]` | admin | List includes the trip's plate, route and start time |
| GET | `/admin/reports/ridership?groupBy=route\|vehicle\|day` | admin | Older report, kept; the dashboard now uses the three below |
| GET | `/admin/reports/operations`, `/finance`, `/sustainability` (`?days=N\|all`) | admin | Analytics and Sustainability pages. Days are Africa/Lagos days. Finance uses `value_naira` recorded per credit transaction (older rows have none and are counted separately) |
| GET/POST/PATCH | `/admin/vehicles[/:id]`, `/admin/vehicles/:id/assign-driver` | admin | Vehicle CRUD (deactivate, no delete), assigned driver, `default_route_id` (the route a TRIP_START from the reader gets) |
| GET/POST/PATCH | `/admin/routes[/:id]`; GET `/routes` | admin / JWT | Routes with JSONB stops; origin, destination and every stop have a label and lat/lng (validated). Optional `path`: the road line, 2–500 `{lat,lng}` points; omitted on PATCH = unchanged, `null` = cleared |
| GET | `/admin/users?role=&search=` | admin | |
| PATCH | `/admin/users/:id/role` | **super admin** | Change a staff role; 409 if the account is a vehicle's assigned driver and is being demoted |
| GET | `/admin/trips` | admin | Includes vehicle, route, driver, passenger count |
| GET / PATCH | `/admin/trips/:id` | admin | Detail with passengers and complaints; PATCH sets the trip's route |
| POST | `/admin/trips/:id/end` | admin | End a trip from the dashboard (the reader is not told, §16) |
| GET | `/wallet/fare` | — | The fare in force: `system_settings.fare_naira`, else env `FARE_NAIRA`. The website reads it; no guessed fallback |
| GET / PATCH | `/admin/settings` | admin / **super admin** | Fare, repeat-tap window, system status (bridge, Paystack mode, database) |
| PUT | `/admin/settings/sustainability` | admin | Fuel and emission assumptions typed in by an admin, with their source |
| GET/POST/DELETE | `/admin/admins[/:id]` | **super admin** | List admins; `{email}` gives an existing account dashboard access; delete removes the right, not the account. Admin routes check the database as well as the token, so removal is immediate |
| GET | `/admin/devices` | admin | TapTrace units: `pending`, `registered`, `removed`, each with `ready` and `missing` (`["vehicle"]` or `["driver"]`; empty unless the unit is registered), `online` (heard from in the last 3 min, `taptrace/online.ts`, computed at request time, never stored), `last_seen`, and the latest `health` report with `health_at` (null until the unit sends one). **Ready** = registered + on an **active** vehicle + that vehicle has a driver (`taptrace/readiness.ts`, the one rule used by the API, `config` and the trip gate). No POST: a unit adds itself over MQTT (§9) |
| GET | `/admin/fleet` | admin | The Control Room's "Vehicles" list: units that are **on a trip** or **ready**, `{device_code, state: on_trip\|ready, vehicle{vehicle_id,plate_number,vehicle_type}, driver{user_id,name}, trip_id, last_position, last_seen, online, health_at}`. The trip is the vehicle's active trip, whoever started it. `health_at` null = the unit never sent a health report (firmware 11), so the dashboard never calls it offline |
| POST / PATCH / DELETE | `/admin/devices/:id/register`, `/admin/devices/:id` | admin | Register `{vehicle_id?, sim_number?}`; edit a registered unit; remove (row kept for trip history) |
| POST / GET | `/admin/devices/:id/commands` | admin | **Remote checks (B6).** POST `{command, args?}` with `command` one of `status`, `gps`, `nfc`, `test`, `retune`, `stop`, `restart` (nothing else is ever sent; `args` = 5 or 10 minutes, only for `gps`/`nfc`). Refused (never queued): not registered (409), **offline** (409), a diagnostic (`gps`/`nfc`/`test`/`retune`) while a trip runs on the unit's vehicle (409) or while another diagnostic is active (409, a unique index enforces it), broker not connected (409, the command is saved as `failed`). Publishes `<id> <command>[ <min>]` to `.../cmd` (QoS 1, **not retained**) and returns the row with status `sent`. GET lists the unit's last 20 commands |
| GET | `/admin/devices/:id/diag?since=<diag_id>` | admin | The unit's console lines, oldest first: only newer than `since`, or the latest 200 with no `since`. The last 500 per unit are kept |
| POST | `/admin/devices/:id/accept-hardware` | admin | Confirm a changed board, modem or SIM on a registered unit |
| GET | `/admin/simulator` | admin | `{enabled, interval_seconds, runs}`; answers even when the simulator is off (the dashboard hides the page then) |
| POST | `/admin/simulator/trips`, `/admin/simulator/trips/:id/end` | admin, **only with `SIMULATOR_ENABLED=true`** (404 otherwise) | Start a simulated trip `{device_id, route_id?, speed_kmh? 5–60}` (a registered TapTrace unit), end it (§7.5). No tap endpoint |
| POST | `/admin/enrol-sessions` | admin | `{device_id}`: start reading cards on a **registered** unit with **no trip running** (5 min; already reading = returns that session). Taps during a session are counted per UID, never charged |
| GET | `/admin/enrol-sessions/:id` | admin | The session with each UID's tap count and who owns it (`linked_to`); closes it first if its time ran out |
| POST | `/admin/enrol-sessions/:id/stop`, `/extend` | admin | End it / 5 more minutes from now (extend is a small addition to the plan) |
| GET | `/admin/cards?search=` | admin | Cards that work now (UID, account, linked at, linked by); first 50 |
| POST | `/admin/cards` | admin | `{uid, user_id, session_id}`: link. The UID must have **3 separate taps** in that session and the session must still be open; refused if the card has an owner (409, names `@username`) or the account already has an active card (409) |
| POST | `/admin/cards/:id/unlink` | admin | `is_active = false` + who/when; the row stays (boarding history points at it) |

In this table `admin` means an account with `is_admin`.

Cards are linked only this way (or by `db/seed.sql` and the deprecated simulators). Admin users list: `?without_card=1` keeps accounts with no active card.

### 7.3 Socket.io events (server → clients)
- `location:update` (a GPS row)
- `trip:started` (same row shape as `/tracking/active`)
- `trip:ended` `{trip_id}`
- `trip:passengers` `{trip_id, passenger_count, action}` (no student name: the event goes to every client, the public site included)

Sockets are **not** required to authenticate yet (known limitation), but **private** events exist since 3 Dec 2026 (plan step B7): the dashboard's socket sends its JWT in the handshake (`auth` is a function, so each reconnect sends the current token; sign-in and sign-out reset the socket). A client emits `enrol:join <session_id>` (acknowledged `{ok}`); only an account that is an admin **in the token and in the database** is let into room `enrol:<session_id>`. Only that room gets `enrol:tap {session_id, uid, count, linked_to}` and `enrol:ended {session_id, reason: stopped|expired|trip_started}` (card UIDs and account names are private). The page treats events as "look again" and reloads counts from the database; while the socket is down it polls every 3 s.

**`admins` room (B5, 3 Dec 2026):** on connect, a socket whose token says admin **and** whose account is still admin in the database joins room `admins` (checked once per connection: an admin removed later keeps receiving until the socket reconnects, a known limit). Only that room gets `device:health {device_id, device_code, health, health_at, last_seen, online}` whenever a unit's health report is saved. Also to that room only (B6): `device:command {command_id, device_id, device_code, command, args, status, ...}` whenever a remote check is sent, moves on or expires, and `device:diag {diag_id, device_id, device_code, command_id, line, received_at}` for each console line. The Fleet page and the Control Room's Vehicles tab treat them as "look again" and reload from REST (they also poll every 5 s / 10 s).

### 7.4 Data model highlights (`db/schema.sql` is the source of truth, applied by hand)
- `users(username UNIQUE, email UNIQUE, password_hash, full_name?, matric_no? UNIQUE, phone?, role, is_admin)`; names lowercased (so uniqueness ignores case), `matric_no` free-format, uppercased, **not verified**. New usernames: 3–30, start with a letter, single `.`/`_` between letters and digits, some names reserved (app rule; the DB check is looser so older accounts still work). A username and a matric number may not name two different accounts (checked in the app)
- `nfc_credentials(nfc_uid, credential_type mifare_card|hce_phone, is_active, registered_at (= linked at), linked_by, unlinked_at, unlinked_by)`: **one active row per UID and one active card per account** (partial unique indexes); unlinking sets `is_active = false`, the row stays. `enrol_sessions(device_id, started_by, started_at, expires_at, ended_at)` (one open per unit) and `enrol_taps(session_id, uid, count, last_at)`. Databases older than 3 Dec 2026 need `db/migrations/2026-12-03_card_enrolment.sql`
- `vehicles(assigned_driver_id)`, `routes(stops JSONB, path JSONB NULL)`; `path` is the road line drawn on the dashboard (NULL = not drawn: maps join the stops with straight segments). Databases older than 3 Dec 2026 need `db/migrations/2026-12-03_route_path.sql`
- `taptrace_devices(device_id, device_code, status pending|registered|removed, vehicle_id, sim_number, firmware_version, last_seen, first_seen_at, registered_at, hardware IDs, `health` JSONB + `health_at`)`; one `registered` unit per vehicle. Databases older than 1 Dec 2026 need `db/migrations/2026-12-01_taptrace_registration.sql`; older than 3 Dec 2026 need `db/migrations/2026-12-03_taptrace_health.sql`. `device_commands(command_id SERIAL, device_id, command, args, status queued|sent|running|done|failed|expired, requested_by, created_at, finished_at)` and `device_diag(diag_id SERIAL, device_id, command_id NULL, line, received_at)` hold the remote checks (B6; a partial unique index allows one active diagnostic per unit; `queued` is in the CHECK but never used, because commands are refused rather than queued). Databases older than 3 Dec 2026 need `db/migrations/2026-12-03_device_commands.sql`
- `trips(device_id, status, is_simulated)`, `location_updates`. `is_simulated` = started from the dashboard Simulator; every report leaves those out, and so does the public website unless the backend runs with `SIMULATOR_ENABLED=true` (decided 3 Dec 2026). Databases older than 3 Dec 2026 need `db/migrations/2026-12-03_simulated_trips.sql`
- `vehicles.default_route_id`; `credit_transactions.value_naira` (the fare in force when the credit moved, for finance); `system_settings` (single row `id = 1`: `fare_naira` NULL = use env, `repeat_tap_seconds`, `sustainability` JSONB, `updated_by`). Databases older than 2 Dec 2026 need `db/migrations/2026-12-01_admin_modules.sql`
- `transit_wallets`, `credit_transactions`
- `boarding_events(alighted_at NULL while aboard)`
- `complaints(category, contact_*)`
- Enums are `VARCHAR` + `CHECK`, not native Postgres enums.

### 7.5 Dev scripts (from `backend/`)
- `yarn trips list|vehicles|drivers|start|end|end-all` (operator backdoor)
- `yarn admin list|add <email>|remove <email>|sync` (admins and the super admin, `docs/DEPLOYMENT.md` §4.8)
- `scripts/mqtt-check.sh`: checks the broker and both tokens
- `scripts/taptrace-console.sh <unit code>` (B4, 3 Dec 2026): operator console from the laptop. Asks for the `movio-operator` token (hidden; or `MQTT_OPERATOR_TOKEN`), prints the unit's `diag` and `config` lines as they arrive and sends what you type to `cmd` (`status`, `gps [min]`, `nfc [min]`, `test`, `retune`, `enrol [min]`, `set loc <s>`, `stop`, `restart`; anything else is refused locally; `help`, `quit`/Ctrl-D). It checks nothing the dashboard checks (online, trip running): the unit is the only judge. Its command numbers start at 9xxxxxxxx so they never collide with the backend's, and the backend shows the unit's answers as plain lines in the dashboard console. `MQTT_HOST` / `MQTT_PORT` / `MQTT_PROTOCOL` point it at a local broker
- **Deprecated (1 Dec 2026):** `yarn simulate`, `yarn simulate:tap`, `yarn simulate:device`, `scripts/taptrace-fake.sh`. Don't maintain them.
- **Dashboard Simulator (decided 3 Dec 2026, replaces "no simulators" for local testing):** `features/simulator` + Dashboard > Simulator. **Local only:** on when the backend has `SIMULATOR_ENABLED=true`, which is **never set on Render**. The admin picks a **registered TapTrace unit** (not a vehicle): the trip opens on the unit's vehicle for that vehicle's assigned driver, records the unit like a reader's trip (same checks as the bridge: registered, has a vehicle, vehicle active with a driver; `last_seen` is not touched), saves a position every 5 s along the route's road line (straight between stops if none), drives to the destination and back until ended. **No simulated taps** (decided 3 Dec 2026): it moves vehicles on the maps only; card taps are tested on the real reader, and the tap rules stay in the bridge. Trips are flagged `is_simulated`: reports leave them out; the dashboard labels them SIM. **The public website shows them only while `SIMULATOR_ENABLED=true` (engineer's decision, 3 Dec 2026)**, so a local backend's website shows the simulation and the deployed one (flag never set) never does; the website has no SIM label. Timers live in the process: a restart with the simulator on ends leftover simulated trips. The real reader stays the evidence for Chapter 4 and the PoC; never demo simulated trips as real. Don't build more simulators beyond this page without asking.

### 7.6 Env (`backend/.env.example`)
- `PORT`, `DATABASE_URL`, `PGSSL`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` (12+ characters), `SUPER_ADMIN_USERNAME` (optional): created or updated at every start; env wins
- `DEVICE_API_KEY` (optional; `x-device-key` for the two HTTP device endpoints; unset = closed in production)
- `MQTT_BROKER_URL` (`mqtts://mqtt.flespi.io:8883`; empty = bridge off), `MQTT_USERNAME` (the `movio-backend` flespi token), `MQTT_PASSWORD` (empty)
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `FARE_NAIRA` (default 200, still to be confirmed with the SUG)
- `CORS_ORIGINS` (comma-separated; required in production)

---

## 8. Clients (status as of July 2026; see the development log for details)
- **Dashboard** (`dashboard/src/pages`, sidebar order): **Control Room** (`ControlRoom`), **Fleet**, **Analytics**, **Sustainability**, **Settings**, plus Login. The old URLs redirect.
  - **Control Room:** one map (polling + `location:update` socket) with a right panel of tabs: *Vehicles* (B8: TapTrace units that are on a trip or ready, unit code first, from `/admin/fleet`; a click on an On-trip entry opens its trip), *Trips* (active first; detail shows passengers, route, destination, complaints, set route, end trip), *Routes* (admin drops labelled pins on the map for origin, destination and stops; drag to adjust; **Draw road line** bends a line through the stops onto the real road: drag round handles, click the line to add one, double-click to remove; the line's ends are the first and last pins; a trip's route shows as that line) and *Complaints* (tied to trips). "Active" means a vehicle on a trip; the Vehicles tab lists units that are on a trip or ready. Vehicles outside the campus fence are named in a chip. The panel can be hidden (button at the right of its tab row; a "Show panel" button then sits on the map; picking something reopens it). "All vehicles" (fit the camera to every located vehicle) is an icon button in that tab row, not on the map; there is no "Campus" map button. The left navigation sidebar can be hidden on wide screens (top-bar button, choice kept in `localStorage`). The top-bar avatar shows two initials.
  - **Fleet** has three tabs (3 Dec 2026): *TapTrace units* (count = units waiting), *Vehicles*, *Drivers*, in the address as `?tab=units|vehicles|drivers` (the old `?tab=cards` falls back to units). One load (`/admin/devices`, `/admin/vehicles`, drivers, `/admin/routes`, `/admin/fleet`) every 5 s and on `device:health`. **Vehicles:** every vehicle with its registered unit (or "No unit"), driver ("Needs a driver"), usual route, In service / Deactivated / On a trip; filters All / In service / No unit / Deactivated; **Add vehicle**, Edit, Deactivate. **Drivers:** driver accounts, the vehicle(s) each is assigned (click to edit the vehicle), that vehicle's unit, on a trip now (from `/admin/fleet`). There is **no Cards tab on Fleet**: card work happens on a unit's own screen (below).
  - **Fleet > TapTrace units** (list): every unit (registered, waiting, removed; filter chips with counts; waiting first, then registered, then removed). A row shows code, Registered / Waiting for setup / Removed, Online chip, On a trip / Ready for trips / Needs a vehicle / Needs a driver, Off campus, Hardware changed, signal bars + dBm (online units that send health), vehicle + driver, **last active** and firmware. **A row opens the unit's own screen** (below); the inline expand is gone.
  - **Unit screen** (3 Dec 2026, `pages/Unit.tsx`, address `/fleet/units/<device_id>?tab=overview|cards|checks|details`; dashboard only, no backend change). Header: back link, code, plate · driver, **Manage / Set up / Register again**, chips (Registered, Online, readiness, **Off campus · X m** when the last position is outside the fence), a Live / "Refreshing every 5 s" badge. Above the tabs: the hardware-changed box (Accept new hardware) and **Needs attention** (`components/unit/unit-issues.ts`): offline, needs vehicle/driver, card reader stuck, no signal, no GPS fix, trip running without a fix, no location for 2+ min on a trip, records piling up (queue rose over 3 reports), late report (90 s), brownouts, check mode, trip mismatch. **Each problem carries suggested checks** (GPS check, Retune NFC, Check status, Stop the check): a button when the unit can take it now (online, sends health, not mid-trip for diagnostics, no diagnostic already running), "After the trip: …" when it has to wait, nothing when the unit is offline. One tap sends the command and opens Checks; the matching button there is ringed. Registered units have four tabs, waiting and removed units show Details only. **Overview:** a signal card (phone-style bars, **dBm worked out from CSQ as −113 + 2 × CSQ**, quality word, raw CSQ; the usual 3GPP table), a heartbeat bar over the 60 s report interval (amber after 90 s), tiles for GPS (fix, satellites, HDOP with its usual band), card reader (checks per 10 s, 0 = Stuck), waiting to send, trip, last restart + brownouts and uptime (counts on between reports), session-only trend lines, then Vehicle and trip (vehicle → edit, driver, usual route, last position → OpenStreetMap link, off-campus line). An offline unit's figures are faded and marked as its last report. A unit that never sent health (firmware 11) says so. **Cards:** the unit's card service: Read cards (off during a trip or while offline, with the reason), countdown, a tile per card read (newest first, "Just read" for 4 s), **one tap shows the owner** (initials, name, @username, linked when/by whom) with Unlink, a new card shows 1/3 → 3/3 and **Link to an account**, and a **Linked cards** lookup (UID, username or name, `GET /admin/cards?search=`, first 50) with Unlink. The reading is kept in the address (`?tab=cards&session=…`); the old `/fleet?unit=…&session=…` link redirects here. **Checks:** the remote checks and console (B6). **Details:** identity, hardware, firmware, the raw last health report, and Remove unit. **Live:** the page reloads every 5 s and at once on `device:health` (the existing "look again" pattern); a trend history is kept in the browser only for as long as the page is open, because the backend stores just the latest report.
  - **Analytics:** operations (trips, boardings, load, by route / vehicle / day) and finance (cash vs app top-ups, credits used, value at the fare recorded). Replaces Ridership.
  - **Sustainability:** measured figures (trips, distance from GPS, boardings) grouped by SDG, with fuel and CO₂ **estimates that stay blank until an admin types real figures and their source**. CO₂ factors are US EPA (petrol 8.887 and diesel 10.18 kg per US gallon).
  - **Settings:** general (fare, repeat-tap window), people and access (admins, staff roles; super admin only for changes), account-deletion requests, system status. Replaces the Admins page.
  - **Campus fence:** dashboard maps now use the same limit as the website and app (SW 7.28887, 5.10894; NE 7.31914, 5.15525).
- **Website:** landing (honest Live/Coming badges, SDG section), survey, waitlist, live map, `/topup` (Paystack), `/complaint`, `/delete-account`, privacy, terms.
- **Mobile** (`mobile/lib/features`): splash, onboarding, auth (secure storage, session-expiry handling), home, live map (sockets, your own location, coordinates, off-campus notices), wallet + credit history, my trips, complaints, routes, profile, legal, help, connectivity banner, NFC/HCE capability check (`nfc_setup_screen.dart`). The live map can be rotated with two fingers (pins counter-rotate to stay upright); the app is locked to portrait (`SystemChrome.setPreferredOrientations` in `main.dart`).
  - **Live map (3 Dec):** zoom 14–19; the fence keeps only the map's **centre** on campus (`containCenter`), so zooming out never trips it. Top-right compass resets rotation and framing; bottom-right locates; bottom-left bus button (badge = vehicles on a trip) opens a sheet (lazy list, pinned header, search from 6 vehicles, nearest first once located, "?" shows the colour key for 6 s). Pins are 20 px (30 px selected, ring in the state colour). Selecting a vehicle **follows** it every frame; dragging pauses that for 6 s, then the camera eases back (no button; the panel's centre button returns at once). Vehicles glide linearly over the gap between pings (shown about one ping behind: the price of smooth motion).
  - **Road lines in the app are for staff only** (roles `driver`, `transport_personnel`): faint line per running vehicle, bold line + A/B/number stop dots for the selected one. Students see only vehicles (engineer's decision, 3 Dec). Fetched from `GET /routes`, at most once a minute. The website has no route lines (public map). "Add Transit Credit" opens the website `/topup` page in the browser (see §15).
  - The NFC screen **only detects** capability. Tapping happens on TapTrace.
  - **HCE phone boarding isn't supported by the firmware:** phones present a random UID, and reading their token needs an ISO-DEP exchange the firmware doesn't do. Cards are the defence path.
- **One design system** (`docs/DESIGN_SYSTEM.md`) for all three. On every map, colour = position freshness (live ≤ 10 s, delayed ≤ 30 s, then offline) and the icon = vehicle type.

---

## 9. TapTrace ↔ backend integration

**Status (1 Dec 2026):** one bridge (`bridge.ts`) handles unit registration and the reader's records. **Tested locally** (throwaway Postgres + Mosquitto, a throwaway script sending messages in firmware 11.1's format: 37 registration and 21 record checks). **Not yet run against flespi or the real reader.** Firmware `fw11_reader` v11.1 publishes to flespi on port 1883 (no TLS yet). It sends `status` but **doesn't listen to `reply`**, so it can't tell whether it is registered.

### 9.1 Decisions agreed
- **The backend decides green/red**, using the existing `authenticateBoarding()` (credits, tap-in/out). The reader shows the result.
- **TapTrace never stops anyone (agreed 1 Dec 2026).** Its beep/light is only a signal for the person in charge (driver or conductor), who may choose to rely on it. Passengers with the app get their boarding result **on their phone, immediately**: the backend must push each tap's outcome to that student (e.g. a per-student Socket.io room / event such as `boarding:result`, plus the existing history endpoints). Phone users don't depend on the reader's feedback at all.
- **Responsibility split (agreed 1 Dec 2026):** the reader reports every physical tap in real time (one event per card arrival); the **backend owns all tap semantics**: double-charge protection, what a quick re-tap of the same card on the same trip means (ignore vs tap-out), any minimum gap. Needed in the bridge because `authenticateBoarding()` toggles: an accidental quick re-tap would otherwise alight the student. Rule to decide in Phase 2 (e.g. a re-tap within N seconds of tap-in is ignored and answered with the same result). Note: a card left resting on the reader can be re-queued about once per send (~1 s) once the network is up; the bridge must treat repeat taps of the same card in quick succession as one (engineer's decision: resting cards are not a real-use case, so the reader is not changed for it).
- **Local fallback:** if no reply arrives within **~3 s**, the reader decides from a cached allowed list and marks the record `offline:true`. The backend processes it when it arrives (Chapter 3's "degraded offline mode").
- **Trip start/stop** comes from the reader's button. The backend maps **device → vehicle → that vehicle's `assigned_driver_id`** and calls the existing trip service. No driver JWT is involved. The report's "driver taps a personal card to start a shift" is a possible later enhancement.
- **Device identity = MQTT credentials** (one flespi ACL token per reader, sent as the MQTT username) **+ the topic**. This closes the "device endpoints are open" TODO for the MQTT path.
  - Token ACLs: see the table in §9.5 (created 1 Dec 2026 with `reply`; **must be edited in the flespi panel for `config`, 2 Dec 2026**).
  - **Unit identity (agreed 1 Dec 2026):** `device_code` (`taptrace-01`; 3–32 of `a-z 0-9 -`) names the unit in topics and the token ACL and is written on the box. `device_id` (UUID) stays the database key. To rename a unit, remove it and give the new code its own token.
  - **Hardware IDs** (ESP32 MAC, modem IMEI, SIM ICCID) only **identify** the parts; the token is what authenticates. The first report is saved; a different value is held in `pending_hardware` until an admin accepts it. It warns and never blocks. Keep real IMEI and ICCID values out of the repo.
- **Timestamps:** the reader stamps records with **network time** (the module receives it, `*PSUTTZ` / `AT+CCLK?`). The backend uses the device time when sane, so queued offline records keep their real time.
- **Registration (agreed 1 Dec 2026): the unit reaches us first.** Its first `status` creates a `pending` row; an admin **registers** it (optionally on a vehicle) or **removes** it. Only `registered` units may work, so every future bridge handler must check this. A removed unit stays removed when it calls again, until an admin registers it again. The code is read from the **topic** (which the token's ACL controls), never from the payload; so only units we gave a token can appear. Removing does not delete the flespi token (by hand).
- **Simulators** (agreed 1 Dec 2026, amended 3 Dec 2026): the real unit is the test that counts. The one exception is the local-only dashboard Simulator (§7.5), which runs inside the backend and doesn't use the HTTP device endpoints. Those endpoints (`/boarding/authenticate`, `/tracking/update`) now need the `x-device-key` header (`DEVICE_API_KEY`, 2 Dec 2026); only the deprecated scripts call them and don't send it. Remove the routes when the scripts go.

### 9.2 Contract
**In use now (agreed 1 Dec 2026, naive reader):** `<code>` = the unit's `device_code` (e.g. `taptrace-01`). QoS 1.
- `movio/taptrace/<code>/events`: one CSV line per record, `EVENT,uid,trip,lat,lng,sats,uptime_ms[,ts]` (`ts` = unix seconds from the reader's network time, `0` if unknown; **8th field accepted since 2 Dec 2026, firmware 11 sends 7**); `EVENT` = `TAP`, `CARD` (B7, only while reading cards; same fields as `TAP`), `TRIP_START`, `TRIP_END`, `LOCATION`; `NOFIX` for lat/lng without a position. CSV keeps each record small on 2G.
- `movio/taptrace/<code>/status`: JSON hardware report on each connect, `{"mac":"AA:BB:CC:DD:EE:FF","imei":"…","iccid":"…","fw":"11.1"}`; every field optional, plus an optional `id`.
- `movio/taptrace/<code>/config` (backend → unit, **retained**, QoS 1, built 2 Dec 2026, plan step B2): `{"v":1,"status":"waiting"|"registered"|"removed","ready":true|false,"vehicle":"FUTA-001"|null,"loc_s":5}` (about 65 bytes). Retained, so a unit gets its current state on every connect, even if the change happened while it was offline or the backend was asleep. `ready` = registered + on an **active** vehicle + that vehicle has a driver (computed on every publish, never stored). **Replaces the old `reply` topic** (removed). **Firmware 11.1 doesn't subscribe to it.** There is no per-tap reply: the reader gives no verdict (§9.1).
- `movio/taptrace/<code>/health` (reader → backend, **built 3 Dec 2026, plan step B5**, QoS 0, every 60 s and right after connect): JSON `{"up":s,"csq":0-31|99,"fix":0|1,"sats":n,"hdop":x,"nfc":checks per 10 s,"q":queue,"trip":0|1,"rst":"last reset","bo":brownouts,"mode":"normal"|"gps"|"nfc"}`; every field optional, invalid fields dropped, unknown ones ignored, max 512 bytes. Saved as the unit's latest report (`taptrace_devices.health`, `health_at`, and `last_seen`); an unknown unit is added as `pending`; the status never changes. **Firmware 11 sends no health** (firmware 12 will), so "online" for it only holds right after a record.
- `movio/taptrace/<code>/cmd` (backend → reader, **backend side built 3 Dec 2026, plan step B6**, QoS 1, **not retained**): text `<id> <command>[ <minutes>]`, e.g. `7 gps 10`; `<id>` = `device_commands.command_id`. Only the fixed list in §7.2, and only to an online registered unit. **Firmware 11 doesn't subscribe to it; firmware 12 (F4) will.**
- `movio/taptrace/<code>/diag` (reader → backend, **built 3 Dec 2026**, QoS 0, max 512 bytes, one line per message): `<id> <text>`; `<id> ok` (accepted; the command becomes `running`), `<id> done` (finished), `<id> err <why>` (refused; `failed`, with the reason on the console); `- <text>` is a line nobody asked for. A `restart` has no `done`: its `ok` ends it. A `stop` answered `done` ends the unit's running diagnostics; a restart's `ok` expires them. The bridge ignores `config` and `cmd` (its own traffic) on its wildcard subscription. Operator console (`diag` read by a laptop, plan B4) is not built.
- These fit the token ACLs (§9.5).

**Earlier JSON proposal (kept for a later reply/fallback version, not in use):**
- Topics: `movio/taptrace/<device_code>/boarding | location | trip | status`, with the same reply topic.
- `boarding`: `{"uid":"C137606A","lat":7.2884,"lng":5.1505,"ts":1796070000,"seq":42,"offline":false}`
- `location`: `{"lat":…,"lng":…,"sats":10,"hdop":0.9,"ts":…}`
- `trip`: `{"action":"start"|"end","ts":…}`
- `status` (on each connect): `{"mac":"AA:BB:CC:DD:EE:FF","imei":"…","iccid":"…","fw":"11.0"}`
- `reply`: `{"seq":42,"result":"tap_in"|"tap_out"|"refused","reason":"insufficient_credits","name":"Ada O."}`
- QoS 1 (flespi supports QoS 0 and 1 only, so never use QoS 2). The backend subscribes with a **persistent session** (`clean: false`, fixed client ID) so messages wait at the broker while it restarts; flespi keeps a persistent session's messages for up to 10 days (100 MB on the free plan).

### 9.3 Backend bridge (built: `backend/src/features/taptrace/bridge.ts`, started from `server.ts`)
- Connects with `mqtt` (username/password from env, fixed client ID `movio-backend`, `clean: false`), subscribes to `movio/taptrace/+/+`, handles messages **one at a time in arrival order**. Incoming messages are parsed and size-checked in `bridge.types.ts`.
- **Set `MQTT_*` on one running backend only** (shared client ID).
- `status`: `recordStatus()` adds an unknown unit as `pending`, saves its hardware IDs, and publishes its `config` (retained). `publishConfig()` is also called when an admin registers, edits or removes the unit, and (`publishConfigForVehicle()`) when its vehicle's driver, plate or active flag changes. It never throws: a broker problem must not fail the admin's request.
- **Card reading (B7):** a `TAP` or `CARD` record from a unit with an open reading session (checked **before** the vehicle gate, so a unit with no vehicle can read cards) is counted for that session and returns: not a boarding, nothing charged. `TAP` only counts when no trip is running on the unit's vehicle and the tap was made after the session began (30 s of clock slack), so taps that waited in a queue are not mistaken for it; `CARD` (later firmware's reading mode) always counts. A `CARD` with no session open is logged and ignored. `TRIP_START` ends the unit's session. Firmware 11 queues a card only once per pending send, so the screen tells the admin to leave ~2 s between taps; a card resting on the reader can add counts by itself (not a real-use case).
- `health` (B5): parsed by `parseHealth()` in `bridge.types.ts`, saved with `saveHealth()`, then `device:health` goes to the `admins` room (§7.3). Garbage is logged and ignored. Card reading (B7) is refused on a unit that **has sent health and is now offline** (409, "…is offline…"); a unit that never sent health is not blocked.
- `diag` (B6): parsed by `parseDiagLine()` (`commands.types.ts`), handled in `commands.service.ts` `recordDiag()`. Lines from a unit that is not `registered` are ignored; otherwise `last_seen` moves, a line carrying the id of one of **this unit's** commands moves that command (`ok` → running only from `sent`; `done` / `err` from `sent` or `running`; a late answer never reopens an expired command), and other lines are stored for the console (an id that isn't this unit's is kept whole as an unsolicited line). A command with no first answer in 60 s becomes `expired`; a running `gps`/`nfc` check expires after its minutes + 60 s (10 by default), a `retune` after 5 min, anything else 60 s. A 15 s timer (`startCommandExpiry`, from `server.ts`) and every read of the command list do it; dashboards are told. `publishCommand()` rejects when the broker connection is down instead of letting the client queue the command.
- `events`: an unknown unit is added as `pending` too (and told `waiting`); `last_seen` updated; **a unit that isn't `registered` = ignored, logged**; no vehicle = ignored, logged.
  - **Record time (2 Dec 2026, plan step B3):** a record's time is its `ts` when that is at most 48 h old and at most 2 min ahead of the server clock; otherwise (no `ts`, `0`, or not credible, which is logged) the server's time. That time is stored as the trip's `start_time` / `end_time`, a boarding's `boarded_at` / `alighted_at`, a credit transaction's `created_at` and a location's `recorded_at`, so records that waited in the reader's queue keep the time they were made. An end time is never earlier than the trip's start or a boarding's start. `LOCATION` and `TAP` belong to **the trip the vehicle was on at that time** (started by then, not ended by then); a tap with no trip at its time is logged, not charged. A location older than 60 s is saved but not pushed to live maps.
  - `TRIP_START`: only for a **ready** unit (B8; registered + active vehicle + driver). Otherwise logs "needs a vehicle" / "needs a driver" and starts nothing. Opens a trip for the vehicle's `assigned_driver_id` on the vehicle's `default_route_id` if set; ignored if one is already active.
  - `TRIP_END`: ends the vehicle's active trip.
  - `LOCATION` with a fix: saved to the active trip.
  - `TAP`: no active trip = logged, not charged. **Same card on the same trip within the repeat-tap window = ignored, comparing record times, not arrival times** (default 30 s; the value is `system_settings.repeat_tap_seconds`, editable in Settings). Otherwise `authenticateBoarding()` (tap-in / tap-out / refused).
  - Reuses the existing socket emitters (`trip:started`, `trip:ended`, `location:update`, `trip:passengers`).
- Off with a warning if `MQTT_BROKER_URL` is empty (REST keeps working).
- Limitations: the 30 s repeat window lives in memory (lost on restart); the reader's clock and the server's can differ by a few seconds, so a tap made in the first seconds of a trip started elsewhere (e.g. `yarn trips start`, server time) might find no trip; a late tap that arrives **after** its trip's `TRIP_END` (records out of order) would leave an open boarding on a finished trip (a reader sends in order, so not expected); records from an unregistered unit are dropped, not replayed; removing a unit leaves its running trip active (end it with `yarn trips end`).

### 9.4 Latency budget (target: tap → result in under 2 s)
2G round trips measured 236–449 ms. Broker ↔ backend ↔ database in Frankfurt should take tens of milliseconds. **Measure end to end** (Phase 5). If it's over 2 s, collapse the boarding queries into one SQL call.

### 9.5 flespi broker + SIM7070G TLS (Phase 1: retire this risk first)
**Broker:** `mqtt.flespi.io`, port **8883 (TLS)** or **1883 (plain)**. Login = a flespi **token as the MQTT username**, empty password. Free plan: 50 active MQTT sessions, 20,000 messages/min, 100 MB persistent-session storage, max 100 tokens. **Free accounts are deleted after 60 days of inactivity** (the always-on backend connection prevents this; don't let the project sit unused for two months).

**Tokens** (flespi panel → Tokens; type **ACL**; everything not listed is denied). Every token must have an expiry. Use a **TTL counted from last use** (e.g. 1 year), so a token in daily use never expires:
| Token | Publish | Subscribe |
| --- | --- | --- |
| `movio-backend` | `movio/taptrace/+/config`, `movio/taptrace/+/cmd` | `movio/taptrace/+/+` |
| `taptrace-<n>` (one per reader) | `movio/taptrace/<code>/events`, `/status`, `/health`, `/diag` | `movio/taptrace/<code>/config`, `/cmd` |
| `movio-operator` (laptop, later; plan step B4) | `movio/taptrace/+/cmd` | `movio/taptrace/+/diag`, `movio/taptrace/+/config` |

**Create `movio-operator` in the flespi panel before using `scripts/taptrace-console.sh`** (it needs the publish/subscribe rules in the table above).

**Edit the two existing tokens in the flespi panel before the backend with `config` goes live** (2 Dec 2026, replaces the old `reply` rules). Only `config` is used today; `cmd`, `health` and `diag` are listed so the tokens are edited once. Until then the backend's `config` publishes are refused by flespi (what exactly happens to the connection was not tested). `scripts/mqtt-check.sh` now tests `config` instead of `reply`.
Topics under `flespi/` are reserved. `<code>` = the reader's `taptrace_devices.device_code` (e.g. `taptrace-01`).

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
| 1 | flespi broker + 2 tokens (backend, `taptrace-01`); SIM7070G TLS test by hand | Go or no-go on flespi |
| 2 | Register `taptrace-01` on the dashboard + backend MQTT bridge + deploy to Render | Reader → backend → dashboard |
| 3 | Firmware v11: JSON + `config` topic (was `reply`) + backend-decided feedback + 3 s fallback + network time + TLS + `secrets.h` | The real tap flow |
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
cd firmware && pio run -e fw10_reader -t upload && pio device monitor -e fw10_reader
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
- TapTrace unit registration: a unit announces itself and works only after an admin registers it; admins can remove it; one registered unit per vehicle; hardware-change warning (a scope addition to the report).
- MQTT via the flespi broker with per-device access tokens (not self-hosted Mosquitto, and not HiveMQ, whose free Serverless plan retires 31 Dec 2026); the TLS result from Phase 1. Chapter 5: a production deployment needs a paid or institution-run broker.
- Carrier NAT, which justifies MQTT.
- Each reader needs a **registered, NIN-linked** SIM with a data plan (NCC rule; a dedicated MTN line was registered 28 Nov 2026).
- Sealing the enclosure (ants got in during field tests).
- Accounts (1 Dec 2026): sign-up is username, email, password; name and matric number are optional profile fields, so MovIO serves non-students too and "student" is unverified. Admin is a flag on a normal account. The `users` table and registration use cases need updating.
- Website top-up identifies the account by username, matric number or email; username rules and the lookup rule in §7.2 (security: money is never sent on an ambiguous match). The payer gives their own email for the Paystack receipt, and lookups are rate limited.
- EN capacitor.
- Two-task firmware.
- Measured results in §5.5.
- Screenshots: the three UIs were redesigned (1 Dec 2026). On the maps a "live" marker now means a position at most 10 s old (the dashboard used 5 s before), which matches the Chapter 3 requirement.
- Dashboard restructure (2 Dec 2026): the admin screens are now Control Room, Fleet, Analytics, Sustainability, Settings (§8). Chapter 3/4 screenshots and the "ridership report" wording need updating; ridership became operations and finance analytics (a scope addition: finance uses the fare recorded per credit transaction). Fare and repeat-tap window are settings, not constants. Routes are drawn with map pins.
- Card enrolment (3 Dec 2026): cards are linked to accounts from the dashboard by reading them on a TapTrace unit (3 separate taps confirm a card; one active card per account, one owner per card; unlink keeps history). Replaces any "cards issued by SQL" wording; the use cases for the transport desk need updating. A MIFARE UID can be copied, so the UID alone is not a secure credential (Chapter 5: card authentication with keys, or HCE tokens). Private socket events for the admin screen are a scope addition.
- Remote checks (3 Dec 2026): an admin can ask an online unit, from the dashboard, for a status, a GPS or NFC check, an NFC retune, a lights-and-sound test, a stop or a restart, and watch what the unit says back. Commands are never queued for an offline unit. Chapter 3/4 can describe this as the remote diagnostics path; Chapter 5: authentication of commands beyond the broker token, and a field procedure for an offline unit. A scope addition.
- Unit health (3 Dec 2026): each unit reports signal, GPS, card-reader checks, queue and restart reason every minute; the dashboard shows online/offline (heard from within 3 minutes) and the figures. A scope addition; Chapter 4 can show real numbers from it once firmware 12 exists (Chapter 5: remote diagnostics, workshop-check procedure for an offline unit).
- TapTrace-first fleet (2 Dec 2026): the system is organised around TapTrace units; a vehicle and its driver are settings attached to a unit. A unit is **ready** (registered, on an active vehicle, vehicle has a driver) before it can run trips; the Control Room lists units that are on a trip or ready. Dashboard screenshots and the "fleet / vehicle management" wording in Chapters 3 and 4 need updating (scope addition).
- Sustainability: fuel and CO₂ figures are admin-entered estimates with a stated source (US EPA factors); only trips, distance and boardings are measured.
- Route lines (3 Dec 2026): a route is stops **plus an optional road line** drawn by an admin on the dashboard (`routes.path`), shown to drivers and transport personnel in the app (a scope addition to the report, which has stops only). Students see vehicles only. Chapter 3/4 route screenshots and the routes use case need updating.
- Unit screen (3 Dec 2026): each TapTrace unit has its own technical screen with live signal in dBm, GPS, card-reader, queue and restart figures, suggested remote checks for the problems it spots, an off-campus indicator, and the card service (read, owner, link, unlink, find a linked card). Scope additions to Chapter 3/4 (admin screens, remote diagnostics); Chapter 5: a stored health history (only the latest report is kept today), card authentication beyond the UID. Chapter 4 can show real figures from it once firmware 12 exists.
- Live map (3 Dec 2026): follow-the-vehicle, a vehicle list with search, and smaller pins are scope additions to the Chapter 3 live-map requirement.

Chapter 5 recommendations include: LTE Cat-1 module, vehicle power + BMS, PCB, active roof antenna, IP54 enclosure, server-side double-tap protection, institution-owned SIMs.

---

## 15. Where things stand (3 Dec 2026)
- [x] Backend REST + Socket.io + Paystack (see the development log for each feature's verification)
- [x] Dashboard, website, mobile (status as in §8; several July branches were noted "not committed". Confirm they're merged before the fresh push)
- [x] **TapTrace hardware bring-up complete:** NFC, GPS (field fix), LEDs/buzzer/button, SIM7070G on MTN 2G, PWRKEY control, EN capacitor, boxed with glands
- [x] Firmware `fw10_reader`: publishes every record over MTN 2G by MQTT (public test broker)
- [x] Phase 0: fresh repo push (30 Nov); deployment prep in code (CORS allow-list, Node 22 pin, graceful shutdown, log fix, CI, Blueprint)
- [x] Deployed (1 Dec): backend on Render, **moved to a new service on 2 Dec 2026** (`https://movio-backend-o1o3.onrender.com`; the earlier `/health` and CORS checks were on the old URL, not repeated on this one), dashboard and website on Vercel and cron-job.org keep-alive (both confirmed by the engineer)
- [x] Android release APK installed on the test phone against the deployed backend (engineer confirmed it worked); helper `mobile/release.sh`
- [ ] Phase 1: flespi. **Done:** broker and two ACL tokens pass `scripts/mqtt-check.sh`; module field limits read. **Pending:** TLS connection test on the SIM7070G (§9.5)
- [ ] TapTrace unit registration: first version, added by hand on the dashboard (`40d901d`), replaced by **self-registration** (`1a6789d`): a unit announces itself, an admin registers or removes it. Pushed. Tested locally on 1 Dec (temporary Postgres + Mosquitto: 37 API and MQTT checks, re-runnable migration, 11 page checks in headless Chromium). **Supabase migration and deploy not confirmed**
- [ ] New account model + profile completion, tap-outside-to-blur, double-back-to-exit fix: committed (`1775fed`; `main` level with `origin/main`), **tested locally on 1 Dec** (throwaway Postgres: reset on the old schema, 79 API checks; backend and website build and lint; dashboard only partly type-checked, never built). Confirm password added afterwards (`4c85497`; mobile analyze + 20 tests). **Database reset and deploy not confirmed; not tried on the phone** (test plan §22)
- [ ] Phase 2: backend MQTT bridge. `87ad08f` was pushed with 5 type errors (it was built on older code and overwrote the registration files; backend-ci failed). **Fixed locally** by merging both into `bridge.ts`: type-check, lint, build, 37 registration + 21 record checks pass. **Pending:** commit and push the fix, `MQTT_*` on Render, `secrets.h` on the laptop, compile firmware 11.1, first real tap end to end
- [ ] Phase 3: firmware v11 (backend-decided feedback, fallback, network time, TLS)
- [ ] **Firmware 12 F1–F3 (3 Dec 2026, written in worktree `../movio-repo-fw12`, copied into the `main` checkout uncommitted on 3 Dec, together with the dashboard checks guide):** env `fw12_reader` (§6). Checked: `pio run -e fw12_reader` compiles (RAM 7.2 %, flash 25.6 %; F1 alone had the same RAM as 11.1); the `config` fields match `buildConfig()` in `bridge.types.ts`. **Bench, 3 Dec (engineer's log, flespi 1883, real backend):** subscribe accepted by flespi; `+SMSUB: "<topic>","<payload>"` format confirmed (parsed first time); config applied live within seconds: registered/ready, ready false after the driver was removed (trip button refused, taps still sent), removed (taps refused, nothing sent), registered again; retained config on reconnect gave `unchanged`; taps, trip start, location every 5 s, trip end all sent. T4 done by a plain restart (state read from flash before the network: `registered, ready yes, FUTA-001`; no `nvs_open` error with the fix). **Not checked:** the out-of-service white LED pattern and trip button while removed, a restart while removed, the new "connection lost: modem said …" line. **Seen, not explained:** an MQTT reconnect right after `TRIP_END` with no logged reason (same code as 11.1; the new log line will name it); the modem needed two PWRKEY pulses at start-up once (same code as 11.1). F4 written and compiled after that (bench T5/T5b not run). Fault watch + dashboard checks guide added 3 Dec (firmware compiles, RAM 7.3 %, flash 26.5 %; dashboard type-check, lint, build pass; **not run on the unit, guide not opened in a browser**). Next: F5
- [ ] Phase 4: card enrolment: backend + dashboard built on branch `finish-line` (plan step B7, see below); the reader's own "enrol mode" (`cmd enrol`, firmware 12) is not built
- [ ] Phase 5: measurements + Chapter 4
- [ ] Manual test plan execution; Chapter 4 write-up
- [ ] Super admin from env + Admins page + `yarn admin` (`249436a`, pushed): tested locally (throwaway Postgres, headless browser); deploy not confirmed. Needs `SUPER_ADMIN_*` set on Render
- [x] Simulators marked deprecated (1 Dec), including `scripts/taptrace-fake.sh`
- [ ] UI refresh (1 Dec): one design system across dashboard, website and app, plus new icons and share image. Merged into the `main` checkout on top of `cdb2434`, **not committed or deployed**. Checked locally (test plan §24). **Not checked:** a real phone (no APK built), website admin and top-up confirm screens
- [ ] Usernames + website top-up by username (1 Dec): merged into `main` from `feat/username-topup` and pushed on 1 Dec; **deploy not confirmed**. Fixes two confirmed bugs: an account that set its matric number to someone's email received that email's top-up, and anyone starting a top-up could read the account's email back from Paystack. Adds a rate limit on the lookup. Tested locally (test plan §25: 71 API checks with Paystack stubbed, the top-up page in headless Chromium; backend and website type-check and lint, website build; app analyze + 23 tests). No schema migration. Write-up draft in `docs/writeups/` (publish after deploy). **Not checked:** a full real Paystack payment, deploy, the limit behind Render's proxies, phone
- [ ] Admin modules (1 Dec, branch `feat/admin-modules`, worktree `movio-repo-admin`, committed as `0ceaf15`, **not merged into `main`, not deployed**): dashboard is now Control Room | Fleet | Analytics | Sustainability | Settings; campus fence on dashboard maps; routes drawn with map pins; configurable fare and repeat-tap window. Tested locally on top of `a1e80a7` (throwaway Postgres + Mosquitto + headless Chromium: 108 API/MQTT checks, 51 dashboard flow checks, 9 live-update checks, 4 website top-up checks; type-check and lint). **Not checked:** deploy, Supabase migration, real reader, a real Paystack payment, a real phone. 
- [ ] Map location and coordinates (2 Dec, committed as `e57d3f4`; **deploy not confirmed**): website, app and dashboard maps can show the user's own position (blue dot, only after the locate button or an earlier yes), say "You're off campus" with the distance, warn with the reason when permission is refused (app also handles "don't ask again" and phone location off), show coordinates and distance from you on vehicles, and list vehicles that are off campus (outside the fence) or have no GPS fix yet instead of losing them. Also fixed: the app dropped running trips that had no GPS fix when it loaded the roster. Tested locally: website in headless Chromium with a stub API and a faked position (denied, on campus, off campus, vehicle card); app `flutter analyze` clean and 32 tests pass (9 new, fake phone location); website and dashboard type-check and lint. **Not checked:** a real phone and real GPS, the dashboard in a browser (needs a login), the real Android permission dialog, deploy. `dart format` also re-wrapped about 45 lines of old code in `live_map_screen.dart`.
- [ ] App "Add Transit Credit" opens the website top-up (2 Dec, committed as `7d33e5c` and pushed; **deploy not confirmed**): the app opens `/topup?username=…&email=…&from=app` in the browser; the page fills the account (as `@username`) and receipt email, removes them from the address bar, and after payment shows "Back to MovIO" (`movio://topup`, declared in AndroidManifest); the app re-reads the balance when it returns to the front. Checked: website type-check and lint, and in headless Chromium the fields are filled from the link. **Not checked:** the address-bar clean-up, the Back button, `flutter pub get` / `flutter analyze` (new `url_launcher`; the engineer runs installs), a real phone, a real Paystack payment. The site URL `https://movioapp.vercel.app` is the app's default; override with `--dart-define=WEB_BASE_URL=`.

- [ ] **`finish-line` merged into `main` (3 Dec), pushed.** Conflicts resolved: the tap rules stay in `bridge.ts` (finish-line's version; the shared `boarding/tap.service.ts` from the simulator branch was removed with the Simulator's taps, engineer's decision); `insertTrip()` takes both `startedAt` and `isSimulated`; test plan §29 for the simulator renumbered to §37. Checked: backend and dashboard type-check, lint, build; merged `schema.sql` twice on a fresh Postgres and all 7 migrations on top. **Not checked:** the merged backend running (re-run test plan §30 and SIM-10), Supabase migrations (simulated trips, card enrolment, health, device commands must be run before Render deploys this), flespi token rules (§9.5).
- [ ] **Finish-line plan (`docs/internal/plans/finish-line.md`), step B1 done on branch `finish-line`, **merged into `main` and pushed 3 Dec; deploy and Supabase migrations not confirmed** (2 Dec).** The two HTTP device endpoints need `x-device-key`; `trip:passengers` no longer carries `student_name`; `authenticateBoarding()` does the open-event check, balance check and charge in one transaction with the wallet row locked (two simultaneous taps charge once). Tested locally on a throwaway Postgres (test plan §28: 401/200/201 by key and environment, socket payload, concurrent taps). **Not checked:** Supabase, Render, the real reader, the dashboard/website/app with the new payload (their code was read, not run). No SQL migration. Next: B2.
- [ ] **Finish-line plan step B2 (config publisher) done on branch `finish-line`, **merged into `main` and pushed 3 Dec; deploy and Supabase migrations not confirmed** (2 Dec).** The backend publishes each unit's `config` (retained) on status, register, edit, remove, and when its vehicle's driver, plate or active flag changes; `notifyUnit` and the `reply` topic are gone; `scripts/mqtt-check.sh` and §9 updated. Tested locally (throwaway Postgres, in-process `aedes` broker, real built server; test plan §29: 23 checks). **Not checked:** flespi (the token rules must be edited first), Mosquitto (not installed here; aedes used), the real reader (firmware 11.1 doesn't read `config`), `scripts/mqtt-check.sh` (syntax only), Supabase/Render. No SQL migration. Next: B8.
- [ ] **Finish-line plan step B3 (device time) done on branch `finish-line`, **merged into `main` and pushed 3 Dec; deploy and Supabase migrations not confirmed** (2 Dec).** `parseRecord` accepts 7 or 8 fields; the reader's `ts` is used when credible; trips, boardings, credit transactions and locations take their time from the record; late `LOCATION`/`TAP` records go to the trip running at their time; the repeat-tap window uses record times. Tested locally (throwaway Postgres, in-process `aedes` broker, real built server; test plan §30: 26 checks; B1 and B2 checks re-run and still pass). **Not checked:** firmware (it doesn't send `ts` yet: that is F5), flespi, Supabase/Render, the dashboard showing these times. No SQL migration. Skipped B8, B7, B5, B6 at the time (B8 was done next).
- [ ] **Finish-line plan step B8 (TapTrace-first fleet, ready units) done on branch `finish-line`, **merged into `main` and pushed 3 Dec; deploy and Supabase migrations not confirmed** (2 Dec).** One readiness rule (`readiness.ts`) used by `GET /admin/devices` (`ready`, `missing`), the `config` message and the bridge's `TRIP_START` gate (a unit that is not ready starts no trip; the log says what is missing). New `GET /admin/fleet`. Dashboard: Fleet shows "Ready for trips" / "Needs a vehicle" / "Needs a driver"; Control Room has a new first **Vehicles** tab (unit code first, plate, driver, On trip / Ready, position age; All / On trip / Ready filter; refetched on trip start/end and every 10 s; the panel is 28 rem wide and the tabs are compact so four fit). Tested locally (throwaway Postgres, in-process `aedes`, built server; test plan §31: 28 backend checks, B1/B2/B3 re-run and pass; dashboard type-check, lint, build; Fleet and Control Room read in headless Chromium). **Not checked:** the map with tiles (the container can't reach them), the click-through from an "On trip" entry, a phone-width screen, flespi, Supabase/Render, the real reader, firmware (it doesn't read `config.ready` yet: that is F-step work). **Decision for the engineer:** ready units without a trip have no position, so they are **listed, not drawn** on the map; the map still shows units on a trip. No SQL migration. Default Control Room tab is still Trips.
- [ ] **Finish-line plan step B7 (card enrolment) done on branch `finish-line`, **merged into `main` and pushed 3 Dec; deploy and Supabase migrations not confirmed** (3 Dec).** New feature folder `backend/src/features/cards`; admin endpoints in §7.2; private socket room (§7.3); the bridge counts `TAP`/`CARD` records of a unit that is reading (§9.3). Boarding now looks up only the **active** card of a UID. Dashboard: Fleet > Cards (moved into a unit's details on 3 Dec, see Fleet tabs below). **SQL to run first:** `backend/db/migrations/2026-12-03_card_enrolment.sql` (also in `schema.sql` and `reset.sql`). Tested locally (throwaway Postgres, in-process `aedes`, built server; test plan §32: 71 backend checks incl. private-room checks, expiry, concurrent link; migration run twice on the old schema and `schema.sql` run twice on a fresh database give the same indexes and columns; B1/B2/B3/B8 scripts re-run and pass; dashboard type-check, lint, build; the Cards tab driven in headless Chromium against a fake unit: live 1/3 → 3/3, reload resumes, link, owner shown, stop, unlink). **Not checked:** the real reader and real cards (firmware 11 queueing: quick taps may count as one, hence "~2 s between taps"), flespi, Supabase/Render, a phone-width screen, the socket across Render's proxy (a long-lived websocket on the free plan), the expiry timer firing on its own (tested by reading a past-due session, not by waiting 5 min), `scripts/*` simulators. **Known limits:** the expiry timer is in memory (lost on restart; the page's polling and any read of the session still close it); card reading is refused on an offline unit only if that unit has ever sent `health` (B5); a trip started by the driver's app while a session is open does not end the session, but its taps are boardings, not counted.
- [ ] **Finish-line plan step B4 (operator console script) done on branch `finish-line`, **merged into `main` and pushed 3 Dec**.** `scripts/taptrace-console.sh <unit code>` (§7.5): subscribes to the unit's `diag` and `config`, sends typed commands to `cmd` with increasing numbers from 9xxxxxxxx. No backend or SQL change. Tested locally (local `aedes` broker, a fake unit that answers `cmd`, the built backend on a throwaway Postgres; test plan §35: 16 checks incl. usage errors, no token, unreachable broker, the retained config shown first, commands and arguments sent as typed, 9 bad lines refused and not sent, quit and end-of-input exit codes, no leftover MQTT processes, and the backend keeping the operator's answers as plain console lines with no command rows). **Not checked:** flespi and the `movio-operator` token (not created yet), TLS on 8883 from the laptop (same flags as `mqtt-check.sh`, which the engineer runs), a real unit (firmware 12 doesn't exist yet), `shellcheck` (not installed here). **Not done from the plan:** "`taptrace-fake.sh`: send the 8th field": the simulators are deprecated and not maintained (§7.5). **Known limit:** the MQTT tool takes the token as an argument, so it shows in `ps` on the laptop while the console runs.
- [ ] **Finish-line plan step B6 (remote checks) done on branch `finish-line`, **merged into `main` and pushed 3 Dec; deploy and Supabase migrations not confirmed** (3 Dec).** Backend: `POST /admin/devices/:id/commands`, `GET .../commands`, `GET .../diag` (§7.2); the bridge reads `diag` lines (§9.2, §9.3), moves commands through sent → running → done / failed / expired, stores the last 500 lines per unit, and tells the `admins` room (`device:command`, `device:diag`, §7.3). Dashboard: Fleet > a unit > **Checks** (buttons, last commands, live console; §8). Small additions to the plan: `GET .../commands` (the page needs the commands' state after a reload) and a unique index that allows one active diagnostic per unit; `enrol` is not in the Checks list (a card-reading session will send it, firmware 12). **SQL to run first:** `backend/db/migrations/2026-12-03_device_commands.sql` (also in `schema.sql`, `reset.sql`). Tested locally (throwaway Postgres, in-process `aedes`, built server, a fake unit script that answers `cmd`; test plan §34: 55 backend checks; migration run twice on the old schema and `schema.sql` on a fresh database give the same columns and indexes; B1/B2/B3/B5/B7/B8 scripts re-run and pass; dashboard type-check, lint, build; Fleet > Checks driven in headless Chromium against the fake unit: status, GPS check with live lines, stop, restart confirm, trip running, offline, firmware 11). **Not checked:** a real unit (firmware 12 with `cmd`/`diag` does not exist yet: F-steps), flespi (the `movio-backend` token must be allowed to publish `.../cmd` and the unit's token to publish `.../diag`, §9.5), Supabase/Render, a phone-width screen, the socket across Render's proxy, the 60 s / minutes+60 s expiry limits against real firmware timing (they are guesses until F4 exists). **Known limits:** a command is accepted on the unit's health/`last_seen` alone, so a unit that dropped off in the last 3 minutes can still be sent one, and then shows "No answer"; the operator console script (B4) is not built.
- [ ] **Finish-line plan step B5 (unit health, online) done on branch `finish-line`, **merged into `main` and pushed 3 Dec; deploy and Supabase migrations not confirmed** (3 Dec).** The bridge accepts `health` (§9.2), saves the latest report on the unit, and pushes `device:health` to a new private `admins` socket room (§7.3); `GET /admin/devices` and `/admin/fleet` return `online` (heard from within 3 min, computed per request) and `health_at`. Card reading is refused on a unit that reports health and is offline. Dashboard: Fleet shows the Online / Offline chip and a health row per unit with the offline workshop-check message; Control Room > Vehicles shows an Offline chip; both update from the socket. A small addition to the plan: `health_at`, so a firmware 11 unit (no health) is shown as "No health reports", not "Offline". **SQL to run first:** `backend/db/migrations/2026-12-03_taptrace_health.sql` (also in `schema.sql`). Tested locally (throwaway Postgres, in-process `aedes`, built server; test plan §33: 24 backend checks incl. private-room checks, the 3-minute rule, enrolment refusal; migration run twice on the old schema and a fresh `schema.sql` give the same columns; B1/B2/B3/B7/B8 scripts re-run and pass; dashboard type-check, lint, build; Fleet and Control Room driven in headless Chromium: live update within 2.5 s, offline text, firmware-11 unit not called offline). **Not checked:** a real reader sending health (firmware 12 does not exist yet: that is the F-steps), flespi (the `taptrace-<n>` token must be allowed to publish `/health`, §9.5), Supabase/Render, a phone-width screen, the socket across Render's proxy. **Known limits:** `admins` room membership is checked once per connection; the remote buttons that need "online" arrived with B6.
- [ ] Dashboard layout, off-campus wording, map rotation (2 Dec; `ab7952b`, `60a6dd9`, `e4d52aa`, `d628173`, all pushed; **deploy and phone checks not confirmed**): Control Room panel and left sidebar can be hidden, "All vehicles" moved into the panel, "Campus" map button removed, the map follows its container's size (so hiding a panel redraws it), two-initial avatar (§8). All four off-campus messages now read "You're off campus · X from the campus premises" (dashboard, website, app notice and chip). The app's live map rotates with two fingers (pins stay upright) and the app is locked to portrait. Checked: dashboard and website type-check and lint; Dart files parse and are formatted. **Not checked:** the dashboard in a browser (panel and sidebar toggles, map redraw, "All vehicles"), `flutter analyze` / `flutter test` for these changes, rotation and the portrait lock on a real phone.

- [ ] Route lines (3 Dec, **uncommitted on `main` except the backend part, `0bab7a2`; not pushed or deployed**): `routes.path` + migration (`2026-12-03_route_path.sql`; the engineer's shared Supabase database already has it, since a line was saved), backend accepts/returns it and `/tracking/active` returns `route_id`; dashboard road-line editor (**engineer confirmed on a local backend: drew, bent and saved a line**); app draws it for staff. Tested locally: throwaway Postgres (migration twice, model + DTO checks, active queries), dashboard type-check/lint/build, app `flutter analyze` + 42 tests. **Not checked:** the HTTP layer with curl, moving pin A / reordering / removing a stop with a line drawn, a running trip's line in Control Room, the staff view on a real phone (needs a driver account), deploy.
- [ ] Live map UX (3 Dec, uncommitted): zoom to 14 with a centre-only fence, 20 px pins, follow mode with pause/resume, bus button + info sheet (lazy, search, "?" key), connectivity banner with white status-bar icons. **Engineer confirmed on the phone:** portrait lock, zoom and reset, the sheet, the offline banner and its status bar, the off-campus locate warning, following with the replay ("it's fine"). Tested locally: widget tests for the sheet, search, key, follow pause/resume, zoom limit, role-gated lines. **Not checked:** the on-campus locate case, "Add Transit Credit" (never tried on the phone), 20+ real vehicles, the glide smoothness in numbers.
- [ ] **Dashboard on a phone (3 Dec, uncommitted on `claude/determined-einstein-wogxsh`; deploy not confirmed).** Dashboard only, no backend or SQL change; from `lg` (1024 px) up nothing changed. Phones get: a **bottom navigation bar** (replaces the hamburger drawer); a compact top bar (logo, Live, trips, aboard, avatar); the **avatar opens an account sheet** (name, role, server status, Log out); dialogs become **bottom sheets** with pinned buttons; tables become **cards** (shared `DataTable`, and Units has its own card list); 44 px touch targets, 16 px inputs; the **Control Room is a full-height map with a draggable bottom sheet** (peek / half / full; `components/control/PanelSheet.tsx`, `sheet-snap.ts`; picking a trip lowers it to half and the camera frames the vehicle above it; the route editor drops it to peek while a pin is placed, wording says Tap on touch screens). Also fixed: `hidden lg:inline-flex` never hid anything because `cn()` doesn't merge classes, so desktop-only buttons showed on phones (now `max-lg:hidden`); `overscroll-contain` stops pull-to-refresh reloading the page. Tested locally (test plan §39: headless Chromium, touch emulation, stub API, 360/390/430 px: no sideways overflow on any page or tab, 18 interaction checks, desktop pixel-diff against the earlier build = noise only; `tsc`, `lint`, `build`). **Not checked:** a real phone (finger drags and flicks, the on-screen keyboard in the route editor, Android Chrome's address bar), real map tiles, the live socket, the account sheet's Log out, the unit Checks/Cards buttons in the card layout. The system-status pill is no longer on every phone screen (it is in the account sheet). Pages with a Segmented/filter row can still be tall on a 360 px phone.
- [ ] **Unit screen (3 Dec, uncommitted on `main`; dashboard only, no backend or SQL change; deploy not confirmed).** §8 "Unit screen": `/fleet/units/<id>` with Overview, Cards, Checks and Details; live from the 5 s reload and `device:health`; realistic signal (dBm from CSQ); suggested checks per problem; off-campus indicator; card service moved here from the inline unit details (Read, owner on one tap, link, unlink, Linked cards lookup); Fleet list rows link to it; `useFleetData` / `useFleetEditing` shared by Fleet and the unit screen; `UnitDetails`, `UnitHealth` and `UnitCardReader` removed. Fixed on the way: React Compiler drops a dependency a callback does not read, so a "version" counter cannot trigger a reload (the linked-cards list is now loaded by its parent, which calls `refresh()`). Tested locally (test plan §40: headless Chromium, 360 / 390 / 430 / 1280 px, a live stub with a Socket.io server and a unit that reports every 12 s: 75 checks passed; `tsc`, `lint`, `build`). A new report appeared on screen about 7 ms after the stub sent it. **Not checked:** a real unit (firmware 12 with health does not exist yet), the real backend and flespi, a real phone, the Socket.io path across Render's proxy, the "late report" and "check mode" suggestions, a real card (firmware 11 queueing), map tiles. **Guesses to confirm with real firmware:** the 60 s report interval, "late" after 90 s, "no location" after 120 s, "queue growing" = three rises in a row.
- [ ] Dashboard Simulator (3 Dec, committed on `main` as `3a655c8`, pushed with the `finish-line` merge; **deploy not confirmed**): §7.5. Backend `features/simulator` (no taps: removed when merging `finish-line`, 3 Dec), `trips.is_simulated` + migration, reports/website exclude simulated trips; dashboard Simulator page, SIM tag in Control Room. Tested locally (test plan §37: throwaway Postgres + Mosquitto + headless Chromium, 17 page checks; backend type-check, lint, build; dashboard build and lint). **Not checked:** on the shared Supabase database, the app with a simulated vehicle, the migration on Supabase.
- [x] Seed: `backend/db/seed-drivers.sql` (5 placeholder drivers, **cannot log in**; random discarded password; the database is shared with the deployed backend). Tested on a throwaway Postgres, twice. Applied to Supabase by the engineer (not seen by Claude: a trip was started right after, which needs a driver).
- [ ] **Fleet tabs (3 Dec, `4693e7e`, merged into `main` and pushed; Vercel deploy not confirmed):** Fleet is now TapTrace units | Vehicles | Drivers (§8); card reading, owner lookup by one tap, link and unlink moved into a registered unit's details; `FleetCards.tsx`, `CardList.tsx`, `ReadingPanel.tsx`, `UnitTable.tsx` removed. Dashboard only (the backend already returned `registered_at`; no SQL). Checked: dashboard type-check, lint, build; the page driven in headless Chromium against a stub API (test plan §38: 45 checks, no page errors). **Not checked:** a real backend and real unit/cards (one-tap owner on firmware 11), the socket live updates, the Link and Unlink dialogs clicked through (same code as before, not re-run), a phone-width screen.
- A throwaway replay script (not in the repo) drove a trip along a drawn line through the open `POST /tracking/update`; no new simulator was added to the repo (§7.5).

- [ ] **Public release docs (3 Dec 2026, worktree `../movio-repo-public`, branch `docs/public-release`, uncommitted).** Root `README.md` (hero = `website/public/og.jpg`), `LICENSE` (**all rights reserved**, source-available; engineer's decision), `SECURITY.md`, `CONTRIBUTING.md` (issues welcome, no PRs), `.github/ISSUE_TEMPLATE/`; public `docs/ARCHITECTURE.md`, `docs/HARDWARE.md`, `docs/API.md`, `docs/README.md`; internal notes moved to `docs/internal/` (engineer's decision) with references updated; dashboard and mobile READMEs rewritten (were template boilerplate); backend/firmware/website READMEs point to the public docs; unused Vite template assets removed from `dashboard/src/assets`; `"license": "UNLICENSED"` + `"private": true` in the three `package.json`; IBM Plex OFL licence copied next to the app's fonts. Checked: every relative link and anchor resolves; all 6 Mermaid diagrams parse and render (Mermaid 11.12, headless Chromium); git history scanned for secrets (none: placeholders only). Firmware comments now point at `docs/internal/plans/` (comment-only change). **Not checked:** how GitHub renders the pages (its Mermaid version), the CI badge (repo is private until flipped).

- [ ] **App download + update notice (3 Dec 2026, same worktree/branch as the public-release docs, uncommitted; engineer's request).** The APK is published as a GitHub Release by `mobile/release.sh publish` (`movio-arm64.apk` + `movio-universal.apk`, SHA-256 in the notes, asks before publishing; refuses non-https backend, missing `key.properties`, existing tag). Website: `/download` page (install steps, Play Protect note, universal fallback, iPhone note) and the landing app section read GitHub's `releases/latest` (`lib/app-release.ts`, cached 1 h in the browser): 404 = "coming soon", API error = buttons without version/size; footer link. App: `features/update` checks the same release once per session and shows "Update available" on Profile, opening `/download`; version from `--dart-define=APP_VERSION` set by `release.sh` (no new package); Profile › Version shows it (was hardcoded `1.0.0`). Checked: website `tsc`, lint, build, pages rendered in headless Chromium against a faked GitHub API (release / 404 / release without APK / 403 / offline: 8 checks, no horizontal overflow); `release.sh` `bash -n`, notes text rendered, two guards run (http backend, no key); app `flutter analyze` clean, `flutter test` 55 pass (13 new). Test plan §41. **Not checked:** a real release, the real download and install on a phone, Play Protect's wording, the browser opening from the card, `release.sh publish` end to end, the 1 h browser cache. Website Prettier: files already fail `prettier --check` on `main` (no `.prettierrc` in `website/`), so new files weren't reformatted. **Scope addition** for the report (§14): app distribution by direct download + in-app update notice.

- [ ] **Fix: live map grey on the phone (3 Dec 2026, uncommitted on `main`).** Release build showed a grey screen on Live map. Phone log: `Unsupported operation: Cannot modify unmodifiable map` from flutter_map's `TileLayer` constructor (`putIfAbsent('User-Agent')` on the tile provider's headers). Cause: the tile cache (3 Dec) gave `CachedTileProvider` the `const _headers` map itself; the plain provider copied it, and the widget tests use the plain one, so they never hit it. Fix: `cachedTileProvider()` in `tile_cache.dart` passes a copy. New `test/tile_cache_test.dart` failed with the phone's exact error before the fix and passes after; `flutter analyze` clean, 57 tests pass. **Not checked:** on the phone (needs a new build).

## 16. Open items (don't assume answers)
- **App downloads:** downloads only work once the repo is **public** (GitHub serves release files of a private repo only to signed-in members). The `/download` page says "coming soon" until then. Each release needs `version:` raised in `pubspec.yaml` (the `+N` build number too). The landing page still says "I'm a final-year Software Engineering student… MovIO is my final year project": out of date since the defence; the engineer decides the new wording.
- **Going public:** before flipping the repo public: enable private vulnerability reporting (SECURITY.md links to it), set description/topics/social preview. The Supabase project ref appears in old commits (not a secret; the password never did).
- **Unit screen trends:** only the latest health report is stored, so the trend lines cover just the time the page has been open. If sponsors need history (uptime, signal over a day), add a small `device_health_log` table (one row per report, trimmed to N days) and a backend read; not built, needs your decision. The suggestion rules and their thresholds (§15) are guesses until firmware 12 reports real data. The unit screen's position (off-campus indicator) exists only while the unit is on a trip.
- **Simulator, before pushing:** run `backend/db/migrations/2026-12-03_simulated_trips.sql` on Supabase first (every report query reads the new column). The app shows simulated vehicles like real ones (no SIM label in Flutter yet); while a local backend on the shared database runs a simulation, the deployed app's students see it too. The status strip at the top of the dashboard counts simulated trips. The unit list doesn't grey out a unit whose vehicle is already on a real trip (starting is refused with a message). While a unit is simulated, records from the real unit with the same code land on the simulated trip (the bridge finds the trip by vehicle): don't simulate a unit that is powered on.
- **Route lines, before pushing:** the migration is already on the shared Supabase database; push the backend and dashboard so Render and Vercel have the code. Until then the deployed app has no `route_id`/`path`, so no lines.
- **Map tiles:** the app, website and dashboard load `tile.openstreetmap.org` directly. Credit is in place (3 Dec): the website and dashboard show it through Leaflet; the app has a small "© OpenStreetMap contributors" line on the live map (opens the licence page), a "Map credits" entry under Profile > Legal & support, and a "Map pictures" note in the Privacy Policy. OSM's public tile servers are meant for light use, so check their tile usage policy and decide on a tile source (hosted free tier, or a self-hosted campus-only file) before real users. Hosted free-tier terms not checked. **Tile caching in the app (3 Dec, uncommitted):** `flutter_map_cache` + `http_cache_file_store` + `path_provider` (`features/tracking/data/tile_cache.dart`), tiles kept 30 days in the phone's cache folder, plain network fallback if the folder can't open. Website and dashboard rely on the browser's own HTTP cache, no tile cache of their own.
- **Pin legibility:** 20 px pins leave a ~10 px icon; confirm on the phone that bus / cab / keke are still told apart with 20 real vehicles.
- **Reordering stops with a line drawn:** the line follows only the first and last pins and stops that are on it; check the editor after reorder/remove.
- **flespi token rules (B2):** edit `movio-backend` and `taptrace-01` as in §9.5 **before** merging B2 / deploying it; create `movio-operator` (B4's console needs it) with the §9.5 rules.
- **`DEVICE_API_KEY`:** after merging B1, leave it unset on Render (the endpoints stay closed, which is intended) unless something must call them. One shared key, not per unit.
- **Admin modules, before pushing:** run `backend/db/migrations/2026-12-01_admin_modules.sql` on Supabase (`docs/DEPLOYMENT.md` §4.2).
- **Field-test GPS spot is off campus (decided 2 Dec 2026):** the fence is the definition of campus, so any position outside it is **off campus** and the fence is not widened. 7.2884 N, 5.1505 E is 52 m south of it. A vehicle there is not drawn on the website or app; it is listed under "Off campus right now" with its coordinates (the dashboard names it in a chip). To show a vehicle on the map during a demo, test inside the fence (south edge 7.28887).
- **Fuel figures:** the Sustainability estimates stay blank until an admin types real figures (with their source). None are defaulted.
- **Card migration (B7):** run `backend/db/migrations/2026-12-03_card_enrolment.sql` on Supabase **before** deploying B7. If its last statement fails, some account has two active cards: the file's header says how to find and unlink them.
- **Health migration (B5):** run `backend/db/migrations/2026-12-03_taptrace_health.sql` on Supabase **before** deploying B5 (two nullable columns, safe to run twice). "Online" is only meaningful for units that send `health` (firmware 12); until then Fleet shows "No health reports" for firmware 11 units.
- **Remote checks migration (B6):** run `backend/db/migrations/2026-12-03_device_commands.sql` on Supabase **before** deploying B6 (two new tables, safe to run twice). The flespi `movio-backend` token must be allowed to publish `movio/taptrace/+/cmd` and the unit tokens `.../diag` (§9.5). Checks only work on firmware 12.
- **Card enrolment on firmware 11:** the reader queues a card only if that UID is not already waiting, so taps closer than ~1-2 s can count as one; the first real test is plan T5c.
- **Admin-ended trips:** the reader isn't told, so the driver may need to press the trip button twice to start the next one.
- **Firmware 12 needs the flespi token rules first:** `taptrace-01` must be allowed to **subscribe** to its `config` and `cmd` (§9.5). Without that, firmware 12 never receives a config, stays `waiting`, and refuses every tap (red). If the board shows that, check the serial log for "subscribe to config refused"; firmware 11 is the fallback.
- **Firmware and registration:** 11.1 sends `status` once per MQTT connect but doesn't subscribe to `config` (the old `reply`), so an unregistered or removed unit still beeps as if the tap was accepted while the backend drops the record. Not yet compiled or run against flespi.
- **Registration migration on Supabase:** the backend from `1a6789d` on needs `taptrace_devices.status`. Run `backend/db/migrations/2026-12-01_taptrace_registration.sql` unless the database was created from the current `db/schema.sql`.
- **Adoption path:** who could adopt or fund it (FUTA Transport Unit / Works, SUG, shuttle owners' association, alumni, grant programmes) — not yet approached. A pilot needs: one vehicle + owner/driver agreement, the transport desk for card issuing and cash top-up, and an operating budget (SIMs + data, cards, hosting beyond free tiers).
- **Phone tapping (HCE):** decide whether to build it (firmware ISO-DEP exchange + Android HostApduService in Kotlin + backend phone tokens). More valuable now that real users are the goal, but only for phones that support card emulation.
- **Fare:** ₦200 per credit, to be confirmed with the SUG transport desk.
- **Map rotation:** the fence now keeps only the centre on campus (3 Dec), so a rotated or zoomed-out map can show a little beyond a FUTA edge (cosmetic). A twist during a pinch rotates slightly (flutter_map default); `enableMultiFingerGestureRace` with a rotation threshold would stop that but changes the pinch feel.
- **Auto-rotate:** the engineer saw auto-rotate turn on after builds. Nothing in the app changes that system setting (no permission, no code); the cause is unknown. The portrait lock stops the app rotating either way. If it still happens, check the phone's Quick Settings and any per-app rotation setting.
- **Wording the system doesn't back** (noticed in the UI refresh, left for the engineer to decide): app and website say a phone can tap to board (no HCE); app onboarding promises when the shuttle will reach your stop (no arrival times exist); website lists ridership analytics as in progress though the dashboard has it; survey and final-year-project wording, including the website's share metadata.
- **Sustainability panel fuel figure:** needs a real number from FUTA's Transport Unit or the driver contact.
- **Database reset + deploy** (`docs/DEPLOYMENT.md` §4.2): confirm `reset.sql` + `schema.sql` were run on Supabase, `JWT_SECRET` rotated, the Render and Vercel deploys of `1775fed` succeeded, a new APK installed and admin re-granted. On the old tables the new backend can't register accounts; while the old backend is still live, anyone can register with `role: "admin"`.
- **flespi TLS on the SIM7070G:** unproven (Phase 1), including server-certificate verification. Also unknown: whether `AT+SMCONF="USERNAME"` accepts the 64-character token (firmware 11.1 logs it if refused).
- **flespi expiry:** tokens have a 1-year TTL; inactive free accounts are removed after two months. Check both before the defence.
- **Android app ID and signing:** app ID changed to **`com.movioapp.app`** (3 Dec 2026, engineer's decision; also iOS/macOS/Linux IDs, `release.sh`, `MainActivity.kt` moved to `kotlin/com/movioapp/app/`). It installs as a **new app** beside the old `com.example.mobile` one: uninstall the old one, sign in again (secure storage is per app). Not yet built (`./release.sh build`). Release signing wired (3 Dec 2026): `build.gradle.kts` reads `android/key.properties` (gitignored, as are `*.jks`) and falls back to the debug key with a Gradle warning when it's missing; steps in `mobile/README.md`. **Pending:** the engineer creates the keystore (outside the repo, backed up) and `key.properties`; the Gradle change has not been built yet.
- **Database credentials:** confirm the Supabase password was rotated (advised 1 Dec) and that Render uses the **session pooler (port 5432)**.
- **Post-deploy check:** run `docs/DEPLOYMENT.md` §6, including the dashboard's Fleet Map without CORS errors.
- **Student verification** (later): matric number + FUTA student email. Until then anyone can claim an unused matric number, which website top-up accepts as an identifier (a username can't contain `/`, so it can't pose as a `CSC/17/1234`-style number, but one without `/` that starts with a letter could be taken as a username first).
- **Admin privileges** (later): one `is_admin` flag for now; no screen to grant it.
- **Top-up lookup, existing rows:** after deploying, run in Supabase; any row returned should be fixed by hand: `SELECT username, matric_no FROM users a WHERE matric_no LIKE '%@%' OR EXISTS (SELECT 1 FROM users b WHERE b.user_id <> a.user_id AND b.username = lower(a.matric_no));`
- **Rate limit** (`shared/middlewares/rateLimit.middleware.ts`): after deploying, check USR-12 (visitors are counted separately behind Cloudflare). The numbers are guesses; watch for shared campus or carrier addresses in the pilot. Counts reset on restart. Login and sign-up are **not** limited (sign-up also reveals whether a username is taken).
- **No password reset** exists.
- **HCE phone boarding:** decide whether to drop it from the demo (recommended) or implement the ISO-DEP exchange.
- **Signal survey at the main FUTA bus stops** (MTN 2G, and other networks).
- Whether the GPS kit patch is passive or active (check the underside: flat = passive).

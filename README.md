<div align="center">

<img src="website/public/og.jpg" alt="MovIO — Stop guessing when the shuttle will show up. Live shuttle tracking and tap-to-board for the FUTA campus." width="100%" />

# MovIO

**Mobility Optimization Via Intelligent Operations**

Smart campus transport for the Federal University of Technology, Akure (FUTA), Nigeria:
NFC tap-to-board, live GPS shuttle tracking and a prepaid transit wallet, built around a purpose-made vehicle reader called **TapTrace**.

A research project of the Federal University of Technology, Akure<br />
**Supervised by Dr. Ibraheem Temitope Jimoh** · Designed and built by Precious Olamilekan Olusola

[![backend-ci](https://github.com/codepraycode/movio/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/codepraycode/movio/actions/workflows/backend-ci.yml)
![Status: proof of concept](https://img.shields.io/badge/status-proof%20of%20concept-0F7A52)
![License: all rights reserved](https://img.shields.io/badge/license-all%20rights%20reserved-lightgrey)

[Website](https://movioapp.vercel.app) · [About the project](https://movioapp.vercel.app/about) · [Live map](https://movioapp.vercel.app/live) · [Get the Android app](https://movioapp.vercel.app/download) · [Architecture](docs/ARCHITECTURE.md) · [TapTrace hardware](docs/HARDWARE.md) · [API](docs/API.md) · [Docs](docs/README.md)

</div>

---

## The problem

FUTA has about **31,000 students** and a **65-vehicle** shuttle fleet (buses, cabs and *keke* tricycles). The service is entirely manual: a flat ₦200 cash fare, no receipts, no tracking, no ridership data, and no digital system has ever been tried.

A survey of **104 FUTA students** (June 2026) found:

| | |
| --- | --- |
| Use the shuttle as their main way of getting around | **78 %** |
| Rarely or never know when the next shuttle will come | **70 %** |
| Have been late for, or missed, a lecture because of transport | **81 %** |
| Have overpaid because the driver had no change | **89 %** |

The Student Union Government (SUG) has said it supports a pilot.

## What MovIO does

| | |
| --- | --- |
| **Tap to board** | Students tap a MIFARE card on the TapTrace reader in the vehicle. One tap = one boarding, paid from a prepaid **Transit Credit** wallet. No cash and no change. |
| **Live tracking** | Every vehicle on a trip reports its GPS position. Students see it on a live map in the app and on the public website. Staff see it in the Control Room. |
| **Transit Credit wallet** | 1 credit = 1 boarding. Top up online (Paystack) by username, matric number or email, or with cash at the transport desk. |
| **Operations dashboard** | **Control Room** (live map, trips, routes, complaints), **Fleet** (TapTrace units, vehicles, drivers, card linking, remote diagnostics), **Analytics** (operations and finance), **Sustainability**, **Settings**. |
| **Sustainability** | Measured trips, distance and boardings, grouped by SDG 4, 9 and 11. Fuel and CO₂ estimates stay blank until an admin enters real figures with their source. |

**Why a card and not the phone?** Only 39 % of surveyed students could confirm their phone has NFC, and most phones can't act as a contactless card anyway. The physical card is the primary credential. Phone tapping is on the roadmap.

## How it works

```mermaid
flowchart LR
    subgraph Vehicle
        TT["TapTrace reader<br/>ESP32 · PN532 NFC · NEO-6M GPS · SIM7070G"]
    end
    TT -- "MQTT over 2G (MTN)<br/>outbound only" --> B[("flespi<br/>MQTT broker")]
    B -- MQTT --> API["Backend<br/>Node · Express · Socket.io<br/>MQTT bridge"]
    API --- DB[("PostgreSQL<br/>(Supabase)")]
    API -- "REST + Socket.io" --> D["Admin dashboard<br/>React · Vite"]
    API -- "REST + Socket.io" --> W["Public website<br/>live map · top-up"]
    API -- "REST + Socket.io" --> M["Student app<br/>Flutter · Android"]
    API -- verify payment --> P["Paystack"]
```

- **Devices talk MQTT, people talk HTTPS.** The mobile network puts the reader behind carrier NAT (a private 10.x.x.x address), so nothing can connect *to* it. It connects *out* to a broker and keeps the link open.
- **The backend owns every decision.** The reader reports each card tap, trip start and end, and its position. The backend decides who is charged, catches double taps, and pushes the result to maps and phones in real time.
- **Units register themselves.** A new TapTrace unit announces itself. It does nothing until an admin registers it to a vehicle that has a driver.

Full detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## TapTrace, the vehicle reader

TapTrace is built from off-the-shelf parts and was assembled and bench-tested for this project:

| Part | Role |
| --- | --- |
| ESP32 DevKit | Main controller; FreeRTOS keeps card reading and networking on separate cores |
| PN532 (I2C) | 13.56 MHz NFC card reader; reads through the enclosure wall |
| NEO-6M + patch antenna | GPS position |
| SIM7070G | Cellular data over MTN 2G (GPRS) |
| LEDs, buzzer, trip button | Feedback for the driver and passenger; start and end a trip |

**Measured on the prototype:** GPS first fix in 144 s cold and 4 s warm, with up to 10 satellites used and HDOP 0.9. The module registers on MTN in seconds. Over MTN 2G, **32 of 32** test records were delivered by MQTT, each about 1 s after it was created. The reader checks for a card about 59 times per second.

Pin map, power design, firmware stages and lessons learned: [docs/HARDWARE.md](docs/HARDWARE.md).

## Tech stack

| Area | Technology |
| --- | --- |
| Backend | Node.js 22, Express, TypeScript, Socket.io, `mqtt`, raw parameterized SQL with `pg`, JWT + bcryptjs, class-validator, winston |
| Database | PostgreSQL on Supabase |
| Admin dashboard | React, Vite, Tailwind CSS, Leaflet / OpenStreetMap, Recharts |
| Public website | React 19, Vite, Tailwind CSS v4, Paystack Inline |
| Student app | Flutter (Android): `flutter_map`, `flutter_nfc_kit`, `geolocator`, secure storage |
| Firmware | C++ on ESP32 (Arduino core, PlatformIO), FreeRTOS, TinyGPSPlus, ArduinoJson |
| Messaging | MQTT via flespi |
| Hosting | Render (backend), Vercel (dashboard and website), GitHub Actions CI |

## Repository layout

```
movio/
├── backend/     REST API, Socket.io and the MQTT bridge to TapTrace units
├── dashboard/   Admin dashboard (Control Room, Fleet, Analytics, Sustainability, Settings)
├── website/     Public site: landing page, live map, Transit Credit top-up, complaints
├── mobile/      Student app (Flutter, Android)
├── firmware/    TapTrace reader firmware (ESP32, PlatformIO): one environment per bench stage
├── scripts/     Broker check and the TapTrace operator console
├── docs/        Architecture, hardware, API, deployment, design system, test plan, legal
└── render.yaml  Backend deployment blueprint
```

## Getting started

You need **Node.js 22** and **yarn 1** for the JavaScript apps, the **Flutter SDK** for the app, **PlatformIO** for the firmware, and a **PostgreSQL** database (Supabase's free tier works).

```bash
git clone https://github.com/codepraycode/movio.git && cd movio
git config core.hooksPath .githooks        # repository commit hooks

# Backend → http://localhost:4000/health
cd backend && yarn install && cp .env.example .env   # set DATABASE_URL and JWT_SECRET
# apply backend/db/schema.sql to your database once, then:
yarn dev

# Dashboard and website (separate terminals)
cd dashboard && yarn install && yarn dev
cd website && yarn install && cp .env.example .env.local && yarn dev

# Student app (physical Android phone on the same network)
cd mobile && flutter pub get
flutter run --dart-define=API_BASE_URL=http://<your-LAN-IP>:4000/api/v1
```

To just *use* the app, download it from the [website](https://movioapp.vercel.app/download) once a release is published.

The backend runs without a broker. Leave `MQTT_BROKER_URL` empty and REST keeps working. Each part has its own README: [backend](backend/README.md) · [dashboard](dashboard/README.md) · [website](website/README.md) · [mobile](mobile/README.md) · [firmware](firmware/README.md). For production, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Project status

MovIO began as a final-year Software Engineering project at FUTA. That project has been **defended and graded**. The current goal is an **investable proof of concept**: a reliable end-to-end demo (card tap → cloud → dashboard map and student phone), real measured numbers and real costs per vehicle.

| Area | State |
| --- | --- |
| Backend, dashboard, website, student app | Built; deployed on Render and Vercel; Android app sideloaded for testing |
| TapTrace hardware | Assembled and bench-tested: NFC, GPS, cellular, MQTT over 2G |
| Reader ↔ backend bridge | Built: registration, taps, trips, locations, health reports, remote checks, card linking |
| Firmware 12 (config, health, remote checks) | Written and compiled; bench testing in progress |
| End-to-end measurements (tap latency, data use, uptime) | Next |
| Pilot on a real vehicle | Planned; needs a vehicle partner and an operating budget |

The project follows one rule throughout: **only claim what has been run and observed.** Anything not yet verified is labelled that way in the docs.

## Roadmap

1. **Measure:** tap-to-result latency, location delay, data per vehicle per day, uptime.
2. **Secure the link:** TLS from the reader to the broker; network time on every record.
3. **Instant results on the phone:** push each boarding result to the student's app.
4. **Pilot package:** hardware v2 (soldered board, LTE Cat-1 modem, 12/24 V vehicle supply, external antenna), cost per vehicle, monthly operating cost.
5. **Later:** phone tapping (HCE) for phones that support it; card authentication beyond the UID.

## Documentation

| | |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Components, data flow, MQTT contract, security model, design decisions |
| [TapTrace hardware](docs/HARDWARE.md) | Parts, pin map, power, firmware stages, measured results |
| [API reference](docs/API.md) | REST endpoints and Socket.io events |
| [Deployment](docs/DEPLOYMENT.md) | Render, Vercel, Supabase, environment variables, rollback |
| [Design system](docs/DESIGN_SYSTEM.md) | Colours, type and components shared by all three apps |
| [Manual test plan](docs/MovIO_Manual_Test_Plan.md) | Test cases mapped to the requirements |
| [Docs index](docs/README.md) | Everything else |

## Partnering and contributions

MovIO is looking for a **pilot partner** (FUTA transport stakeholders, shuttle operators) and **sponsors** to move from proof of concept to pilot. If that's you, email **preciousbusiness10@gmail.com** or open a [GitHub issue](https://github.com/codepraycode/movio/issues). Built by Precious Olamilekan Olusola ([codepraycode](https://codepraycode.vercel.app/)).

Bug reports and suggestions are welcome as issues. Code contributions aren't being accepted right now; see [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, follow [SECURITY.md](SECURITY.md).

## License

Copyright © 2026 Precious Olamilekan Olusola ([codepraycode](https://codepraycode.vercel.app/)). **All rights reserved.** The source is published so it can be read and evaluated. It is not open source: copying, modifying, deploying or distributing it needs written permission. See [LICENSE](LICENSE).

## Citing MovIO

Use GitHub's **Cite this repository** button (from [`CITATION.cff`](CITATION.cff)), or the citation on the [About page](https://movioapp.vercel.app/about).

## Acknowledgements

- **Dr. Ibraheem Temitope Jimoh**, who supervised MovIO as a final-year project at FUTA.
- The FUTA students who answered the survey, the shuttle driver who gave an interview, and the FUTA Student Union Government.
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

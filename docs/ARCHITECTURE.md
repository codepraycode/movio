# MovIO architecture

This document explains how MovIO is put together and why. For every kind of tap (cards, phones, unknown items) see [TAPPING.md](TAPPING.md). For endpoints see [API.md](API.md). For the reader hardware see [HARDWARE.md](HARDWARE.md). For hosting see [DEPLOYMENT.md](DEPLOYMENT.md).

## Contents

1. [Components](#components)
2. [Two channels: MQTT for devices, HTTPS for people](#two-channels-mqtt-for-devices-https-for-people)
3. [A tap, end to end](#a-tap-end-to-end)
4. [TapTrace units: registration and readiness](#taptrace-units-registration-and-readiness)
5. [MQTT contract](#mqtt-contract)
6. [Backend](#backend)
7. [Data model](#data-model)
8. [Clients](#clients)
9. [Deployment](#deployment)
10. [Security model](#security-model)
11. [Key decisions](#key-decisions)

## Components

```mermaid
flowchart TB
    subgraph Vehicle["In each vehicle"]
        TT["TapTrace reader (ESP32)<br/>core 1: NFC, lights, buzzer, button<br/>core 0: modem task (SIM7070G)"]
    end
    subgraph Cloud
        BR[("flespi MQTT broker<br/>mqtt.flespi.io")]
        BE["Backend (Render, Frankfurt)<br/>Express REST · Socket.io · MQTT bridge"]
        DB[("Supabase Postgres<br/>eu-central-1")]
        PS["Paystack"]
    end
    subgraph Clients
        DA["Admin dashboard (Vercel)"]
        WE["Public website (Vercel)"]
        AP["Student app (Android)"]
    end
    TT <-->|"MQTT · MTN 2G"| BR
    BR <-->|"MQTT over TLS"| BE
    BE <--> DB
    BE <-->|"REST + Socket.io (JWT)"| DA
    BE <-->|"REST + Socket.io"| WE
    BE <-->|"REST + Socket.io (JWT)"| AP
    WE -->|"Paystack Inline"| PS
    BE -->|"server-side verification"| PS
```

| Component | Folder | Role |
| --- | --- | --- |
| TapTrace reader | `firmware/` | Reads cards, tracks the vehicle, reports to the broker. Makes no boarding decisions |
| Backend | `backend/` | The only component with business logic: accounts, wallet, trips, boarding rules, the MQTT bridge, live events |
| Admin dashboard | `dashboard/` | Operations: live map, trips, routes, fleet, card linking, remote checks, analytics, settings |
| Public website | `website/` | Landing page, public live map, Transit Credit top-up, complaints, legal pages |
| Student app | `mobile/` | Live map, wallet, trip history, complaints, profile |

## Two channels: MQTT for devices, HTTPS for people

- **Devices use MQTT only.** MTN gives the reader a private address behind carrier NAT (10.x.x.x was measured), so no server can open a connection *to* it. The reader connects *out* to a broker and keeps the session open. MQTT is light on a 2G link, it lets the backend push configuration and commands back down the same connection, and QoS 1 retries delivery when the network drops.
- **People use HTTPS (REST) plus Socket.io**, authenticated with JWTs. Socket.io carries live updates: vehicle positions, trips starting and ending, passenger counts, unit health.

The backend keeps a persistent MQTT session (`clean: false`, fixed client ID). If it restarts, the broker holds QoS 1 messages until it reconnects.

## A tap, end to end

```mermaid
sequenceDiagram
    autonumber
    participant S as Student (card)
    participant R as TapTrace reader
    participant B as flespi broker
    participant API as Backend (bridge)
    participant DB as Postgres
    participant C as Maps and apps
    S->>R: taps card
    R->>R: green + beep ("queued")
    R->>B: TAP,C137606A,1,7.29,5.15,9,123456,1796070000 (QoS 1)
    B->>API: events message
    API->>API: unit registered? trip running at that time?<br/>same card within the repeat-tap window?
    API->>DB: one transaction: lock wallet, check balance,<br/>debit 1 credit, record boarding
    API-->>C: trip:passengers (Socket.io)
```

- **The reader doesn't judge.** Its green light means "this tap is queued to send", not "this student may board". It never turns anyone away; the light is a signal for the driver.
- **The backend owns tap rules.** A tap boards (−1 credit) or, on a second tap, alights. A repeat of the same card on the same trip inside the **repeat-tap window** (default 30 s, a setting) is ignored. Times are compared using the record's own time, not its arrival time.
- **Records keep their real time.** Each record can carry the reader's network time (`ts`). The backend uses it when it is credible (at most 48 h old and at most 2 min ahead). Records that waited in the reader's queue are filed under the trip that was running when they were made.
- **Double charging is prevented in the database.** The open-boarding check, the balance check and the debit run in one transaction with the wallet row locked. Two simultaneous taps charge once.
- **Trips come from the reader's button.** `TRIP_START` opens a trip for the vehicle's assigned driver, on the vehicle's usual route. `TRIP_END` closes it.
- **Cards and phones look the same to the backend.** A linked phone answers the reader with a token instead of a card UID (a phone's own UID is random on every tap). The record and the rules are identical. Every case, with diagrams: [TAPPING.md](TAPPING.md).

## TapTrace units: registration and readiness

```mermaid
stateDiagram-v2
    [*] --> pending: unit's first message
    pending --> registered: admin registers it
    pending --> removed: admin removes it
    registered --> removed: admin removes it
    removed --> registered: admin registers it again
```

- A unit is identified by its **device code** (e.g. `taptrace-01`), which is printed on the box and appears in its MQTT topics. Its **broker token** authenticates it. The backend reads the code from the topic, which the token's ACL controls, and never from the payload.
- The ESP32 MAC address, the modem IMEI and the SIM ICCID are recorded on first contact. If any of them later changes, the dashboard warns until an admin accepts the new hardware. The warning never blocks the unit.
- A unit is **ready** when it is registered, attached to an **active** vehicle, and that vehicle has a **driver**. Only a ready unit can start trips. One rule (`backend/src/features/taptrace/readiness.ts`) serves the API, the unit's config and the trip gate.
- The backend sends each unit its state as a **retained** `config` message. A unit that reconnects gets its current state at once, even if the change happened while it was offline.

## MQTT contract

`<code>` is the unit's device code. All topics live under `movio/taptrace/<code>/`.

| Topic | Direction | QoS | Payload |
| --- | --- | --- | --- |
| `events` | reader → backend | 1 | CSV, one record per message: `EVENT,uid,trip,lat,lng,sats,uptime_ms[,ts]`. `EVENT` is `TAP`, `CARD`, `TRIP_START`, `TRIP_END` or `LOCATION`. `NOFIX` stands in for lat/lng when there is no position |
| `status` | reader → backend | 1 | JSON on every connect: `{"mac","imei","iccid","fw"}` (all optional) |
| `health` | reader → backend | 0 | JSON every 60 s: uptime, signal (CSQ), GPS fix, satellites, HDOP, NFC checks per 10 s, queue length, trip, last reset reason, brownouts, mode |
| `diag` | reader → backend | 0 | One console line: `<id> ok`, `<id> done`, `<id> err <why>`, or `- <text>` |
| `config` | backend → reader | 1, **retained** | `{"v":1,"status":"waiting\|registered\|removed","ready":true,"vehicle":"FUTA-001","loc_s":5}` |
| `cmd` | backend → reader | 1, not retained | `<id> <command>[ <minutes>]`, e.g. `7 gps 10` |

Why CSV for events: each record stays small on a 2G link, and the format is easy to read in a serial log.

**Remote checks.** From the dashboard, an admin can send an online unit one of a fixed list of commands: `status`, `gps`, `nfc`, `test`, `retune`, `stop`, `restart`. The unit's console lines come back on `diag` and stream live to the dashboard. Diagnostics are refused while a trip is running. A command is never queued for an offline unit.

**Broker access control.** Each party has its own flespi ACL token, and anything not listed is denied:

| Token | Publish | Subscribe |
| --- | --- | --- |
| backend | `+/config`, `+/cmd` | `+/+` |
| one per reader | its own `events`, `status`, `health`, `diag` | its own `config`, `cmd` |
| operator console | `+/cmd` | `+/diag`, `+/config` |

## Backend

```
backend/src/
├── server.ts           HTTP server, Socket.io, MQTT bridge start-up
├── app.ts              routes and middleware
├── config/             environment, database pool, security
├── shared/             middleware, errors, sockets, utils (jwt, logger, paystack, health)
└── features/<name>/    *.routes → *.controller → *.service → *.model (+ types, socket)
```

Features: `admins`, `auth`, `boarding`, `cards`, `complaints`, `reports`, `routes`, `settings`, `simulator`, `taptrace`, `tracking`, `trips`, `users`, `vehicles`, `wallet`.

- **SQL is written by hand and parameterized.** There is no ORM, so every query can be read and explained.
- **Validation and errors:** `class-validator` DTOs, an `AppError` hierarchy and a central error middleware. Every response uses the envelope `{ success, message, data }`.
- **One process.** The MQTT bridge and the timers (command expiry, card-reading sessions) run inside the web service, because the host's free plan has no background workers. The bridge handles messages one at a time, in arrival order.
- **Live events** (Socket.io): `location:update`, `trip:started`, `trip:ended`, `trip:passengers` go to everyone and carry no student names. Private rooms, for admins only and checked against the database, carry `device:health`, `device:command`, `device:diag`, `enrol:tap` and `enrol:ended`.

## Data model

`backend/db/schema.sql` is the source of truth. Dated migrations are in `backend/db/migrations/`.

```mermaid
erDiagram
    users ||--o| transit_wallets : has
    users ||--o{ nfc_credentials : "owns (one active)"
    transit_wallets ||--o{ credit_transactions : records
    vehicles ||--o| taptrace_devices : "carries (one registered)"
    users ||--o{ vehicles : "assigned driver"
    routes ||--o{ vehicles : "usual route"
    vehicles ||--o{ trips : runs
    taptrace_devices ||--o{ trips : records
    trips ||--o{ location_updates : has
    trips ||--o{ boarding_events : has
    nfc_credentials ||--o{ boarding_events : "tapped"
    taptrace_devices ||--o{ device_commands : receives
    taptrace_devices ||--o{ device_diag : sends
```

- **Accounts:** sign-up needs a username, email and password only. Name, matric number and phone are optional. Roles are `user`, `driver` and `transport_personnel`. Admin is a separate flag.
- **Cards and phones:** `nfc_credentials` holds both (`mifare_card` with the UID, `hce_phone` with the phone's token). One active card and one active phone per account, one active owner per identifier, enforced by partial unique indexes. Unlinking keeps the row, because boarding history points at it.
- **Money:** each credit transaction records the naira value of a credit at that moment, so finance reports survive fare changes.
- **Settings:** a single `system_settings` row holds the fare, the repeat-tap window and the sustainability assumptions.
- Enums are `VARCHAR` plus `CHECK`, not native Postgres enums.

## Clients

All three share one design system ([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)). On every map, a marker's colour shows how fresh its position is (live ≤ 10 s, delayed ≤ 30 s, then offline) and its icon shows the vehicle type.

- **Dashboard** (React + Vite): Control Room, Fleet (TapTrace units, vehicles, drivers; a live screen per unit with signal, GPS, card-reader health, suggested checks, card linking and a remote console), Analytics, Sustainability, Settings. It works on phones too.
- **Website** (React 19 + Vite): landing page, public live map (no driver names), Transit Credit top-up with Paystack, complaints, account deletion, privacy and terms.
- **Student app** (Flutter, Android): live map with follow mode and a vehicle list, wallet and credit history, trips, complaints, routes, profile, and tap-to-board setup, which links an NFC phone to the account. Top-up opens the website.

## Deployment

| Part | Host | Notes |
| --- | --- | --- |
| Backend | Render web service, Frankfurt | Native Node runtime. Deploys from `main` after `backend-ci` passes (`render.yaml`) |
| Dashboard, website | Vercel | One project each; rebuilds only when its folder changes |
| Database | Supabase Postgres, eu-central-1 | Session pooler (IPv4). Schema changes applied by hand before the code that needs them |
| Broker | flespi | Backend on 8883 (TLS) |
| Keep-alive | cron-job.org → `GET /health` every 10 min | Keeps the free-tier backend and database awake |

Step-by-step runbook: [DEPLOYMENT.md](DEPLOYMENT.md).

## Security model

| Concern | Approach |
| --- | --- |
| Passwords | bcrypt hashes (`bcryptjs`) |
| API access | JWT. Roles are checked in Express. Admin routes check the database as well as the token, so removing an admin takes effect at once |
| Database | Row-level security is on with no policies, which locks out Supabase's public REST API. Only the backend connects, so every authorization rule lives in Express |
| Payments | Paystack verified server-side. Crediting is idempotent. Paystack receives the payer's email, never the account owner's. Top-up lookups are rate limited and refuse ambiguous matches |
| Device identity | One broker token per reader, with topic ACLs. The device code comes from the topic, never the payload |
| Remote commands | A fixed allow-list. Sent only to an online, registered unit. Never retained |
| Privacy | Public live events and the public map carry no student or driver names. Card UIDs and account names travel only in admin-only rooms |

**Known limitations** (part of the proof-of-concept scope, with fixes on the roadmap):

- A MIFARE card UID can be copied, so the UID alone is not a secure credential. A linked phone's token is fixed, so it is no stronger (challenge–response is the next step).
- The reader firmware doesn't read phones yet; linking a phone is built in the backend and the app.
- The reader → broker link uses plain MQTT (port 1883) until TLS on the SIM7070G has been tested.
- Socket.io doesn't require authentication for public events. Admin-room membership is checked once per connection.
- Matric numbers are self-declared, not verified.
- No password reset yet; sign-up and login are not rate limited.
- The repeat-tap window and some timers live in memory and reset on restart.

## Key decisions

| Decision | Why |
| --- | --- |
| ESP32, not Raspberry Pi | Cost, power draw, instant boot, no SD card to corrupt in a vehicle |
| SIM7070G on 2G | MTN doesn't publicly offer LTE-M or NB-IoT, and this module can't use ordinary 4G. The production recommendation is an LTE Cat-1 module |
| MQTT, not HTTP from the device | Carrier NAT rules out inbound connections. MQTT keeps one cheap, long-lived session that works both ways |
| flespi as broker | Free plan with TLS and plain ports on the same broker, per-token ACLs and persistent sessions. A self-hosted broker doesn't fit an HTTP-only host |
| Physical card first, phone as an option | Only 39 % of surveyed students could confirm their phone has NFC. Students whose phone can emulate a card may link it as well |
| Backend decides, reader reports | One place for the rules. The reader stays simple and keeps reading cards even when the network is slow |
| Express + raw SQL | Every line can be read and explained. No framework or ORM magic |
| Supabase Postgres | A free database that pauses when idle rather than being deleted |

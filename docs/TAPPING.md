# Tapping to board: cards, phones and anything else

This document explains **everything that can happen when something touches a TapTrace reader**: a MovIO card, a linked phone, a phone that isn't linked, a stranger's card, a bank card, a sticker, a keychain. It follows each tap from the reader's lid to the student's wallet, and covers how a student **links a phone** so it can board in place of a card.

Related: [ARCHITECTURE.md](ARCHITECTURE.md) (the whole system), [HARDWARE.md](HARDWARE.md) (the reader), [API.md](API.md) (endpoints).

> **Status (3 Dec 2026).**
> - **Card tapping:** built end to end: reader firmware (`fw11_reader`, `fw12_reader`), MQTT bridge, boarding rules.
> - **Phone linking:** backend and app built, tested locally, not yet tried on a real phone.
> - **Phone tapping at the reader:** written in **firmware 12.2** (`fw12_reader`, 3 Dec 2026), **compiled, not yet run on the board**. Firmware 11 and 12.1 treat a phone like any unknown card. Requirements and bench tests: [internal/plans/hce-phone-tap.md](internal/plans/hce-phone-tap.md).
>
> - **One boarding per account per trip, no tap-out, and push notifications of each tap's result** (3 Dec 2026, engineer's rules): backend built and tested locally; app side written, not yet run (needs Firebase set up). Not yet committed or deployed.
>
> Sections marked **(fw 12.2)** describe the phone path as written in firmware 12.2; they become "verified" only after the bench tests.

## Contents

1. [The big picture](#the-big-picture)
2. [What the reader does with anything on its lid](#what-the-reader-does-with-anything-on-its-lid)
3. [What the backend does with a tap](#what-the-backend-does-with-a-tap)
4. [Every kind of item, side by side](#every-kind-of-item-side-by-side)
5. [A card tap, step by step](#a-card-tap-step-by-step)
6. [One boarding per trip, and the repeat-tap window](#one-boarding-per-trip-and-the-repeat-tap-window)
7. [Push notifications](#push-notifications)
8. [Why a phone needs a token](#why-a-phone-needs-a-token)
9. [Linking a phone](#linking-a-phone)
10. [A phone tap, step by step (fw 12.2)](#a-phone-tap-step-by-step-fw-122)
11. [Keeping the phone link correct](#keeping-the-phone-link-correct)
12. [The reader–phone exchange in bytes](#the-readerphone-exchange-in-bytes)
13. [Card-reading sessions (linking cards from the dashboard)](#card-reading-sessions-linking-cards-from-the-dashboard)
14. [The parts, file by file](#the-parts-file-by-file)
15. [Data model](#data-model)
16. [Security and limits](#security-and-limits)
17. [Testing](#testing)
18. [Troubleshooting](#troubleshooting)
19. [Terms](#terms)

## The big picture

Three rules shape everything below:

- **The reader reports, the backend decides.** TapTrace never says "you may board" or "you may not". It reads an identifier, queues it, and sends it. Its light and beep only mean "I've got this tap" (or "I couldn't take it"). The backend applies every rule.
- **A trip is a bucket of riders.** During an active trip, real or simulated, every tap by a known account is a boarding. Each **account** is in a trip's bucket at most once: the first tap charges one credit; any later tap on that trip, with the same card or the account's linked phone, charges nothing and adds nothing. There is no tap-out.
- **Every identifier is looked up the same way.** A card's serial number and a phone's token both end up as one string in `nfc_credentials.nfc_uid`. Boarding doesn't care which kind it was.

```mermaid
flowchart LR
    I["Item on the lid<br/>card, phone, sticker..."] --> R["TapTrace reader<br/>reads an identifier"]
    R -->|"TAP record over MQTT"| B["Backend bridge<br/>unit and trip checks"]
    B --> A["Boarding rules<br/>who is it? aboard? credit?"]
    A --> O1["Tap-in: 1 credit"]
    A --> O2["Already on this trip:<br/>no charge"]
    A --> O3["Refused: unknown or no credit"]
    B --> O4["Ignored: no trip, repeat,<br/>unit not ready"]
    A --> P["Push to the student's phone"]
```

## What the reader does with anything on its lid

The reader's PN532 chip looks for **ISO 14443 type A** items (the common contactless standard) about 50 times a second. Anything else, such as some ID cards, FeliCa or ISO 15693 tags, metal or plastic, is simply not seen.

```mermaid
flowchart TD
    S(["Every ~20 ms: is anything there?"]) --> D{"Type A item<br/>answers?"}
    D -->|"no"| S
    D -->|"yes"| N{"Already on the lid?<br/>same identifier, not yet lifted"}
    N -->|"yes, still resting"| S
    N -->|"no, a new arrival"| P{"Talking card?<br/>SAK bit 0x20<br/>(fw 12.2)"}
    P -->|"no: MIFARE card, sticker"| U["Identifier = its UID<br/>e.g. C137606A"]
    P -->|"yes: phone, bank card"| SEL["Send SELECT MovIO<br/>waits at most 400 ms<br/>(fw 12.2)"]
    SEL --> AN{"Answer"}
    AN -->|"token + 90 00"| T["Identifier = token<br/>P3F9A...2A8C"]
    AN -->|"69 85: MovIO app,<br/>phone not linked"| RL["Red + long beep<br/>nothing sent"]
    AN -->|"6A 82, silence, other"| U
    U --> Q{"Room in the send queue,<br/>unit in service?"}
    T --> Q
    Q -->|"yes"| G["Queue TAP record<br/>green + quick double beep"]
    Q -->|"no"| RL2["Red + long beep<br/>nothing sent"]
    G --> M["Modem task sends it<br/>(core 0, never blocks reading)"]
```

**Firmware 11 and 12.1** have no "talking card" branch: every item goes straight to "Identifier = its UID". That includes phones, which show a new random UID each time.

**Firmware 12.2** asks only items that accept commands (SAK bit `0x20`), and only when they **arrive**. It remembers the UID each item showed on its last check, so a phone resting on the lid is not asked again on every check. If a resting phone shows a new random UID, it is asked again; the same token means the same phone, so it is still one tap. The phone's answer time is measured separately from the card check, so a slow phone never trips the reader's "checks stalled" self-healing.

Details that matter:

- **One event per arrival.** An item is "on the lid" until it has been missed for 3 checks and 400 ms. Lifting and re-tapping makes a new event; resting doesn't.
- **No duplicates waiting.** An identifier already waiting in the send queue isn't queued again (green + double beep still plays: "it's in").
- **Out of service** (firmware 12: the unit is waiting for registration or was removed): red + long beep, nothing is queued.
- **No trip running on the reader:** the tap is still sent with `trip=0`, and the backend decides. Firmware 10 refused these on the reader; firmware 11 and 12 report them.
- **During a GPS or NFC check** (remote diagnostics) taps are read but not sent.
- The light means **"queued", not "boarded"**. The driver may use it as a signal; the real result is in the backend (and, later, on the student's phone).

The record sent for every tap:

```
TAP,<identifier>,<trip 0|1>,<lat>,<lng>,<satellites>,<uptime ms>[,<unix time>]
TAP,C137606A,1,7.295000,5.146000,9,123456,1796070000
```

## What the backend does with a tap

The MQTT bridge (`backend/src/features/taptrace/bridge.ts`) takes records **one at a time, in arrival order**. Each check below is a place where a tap can stop.

```mermaid
flowchart TD
    IN(["TAP record arrives"]) --> V{"Readable?<br/>identifier = card UID 8-20 hex<br/>or phone token P + 32 hex"}
    V -->|"no"| X1["Logged, dropped"]
    V -->|"yes"| K{"Unit known?"}
    K -->|"no"| X2["Unit added as pending<br/>record dropped"]
    K -->|"yes"| REG{"Unit registered?"}
    REG -->|"no: pending or removed"| X3["Logged, dropped"]
    REG -->|"yes"| ENR{"Card-reading session<br/>open on this unit?"}
    ENR -->|"yes, no trip running,<br/>and tapped after it began"| X4["Counted for the session<br/>never charged"]
    ENR -->|"no, or a trip is running<br/>(a trip wins)"| VEH{"Unit on a vehicle?"}
    VEH -->|"no"| X5["Logged, dropped"]
    VEH -->|"yes"| TR{"Trip running on that vehicle<br/>at the tap's own time?"}
    TR -->|"no"| X6["Logged: not charged<br/>(a CARD record: ignored)"]
    TR -->|"yes"| RP{"Same identifier, same trip,<br/>within the repeat-tap window?"}
    RP -->|"yes"| X7["Ignored as a repeat"]
    RP -->|"no"| AUTH["authenticateBoarding()"]
```

Then the boarding rules (`backend/src/features/boarding/boarding.service.ts`), all in **one database transaction** with the student's wallet row locked:

```mermaid
flowchart TD
    A(["authenticateBoarding(identifier, trip)"]) --> C{"Active credential<br/>with this identifier?<br/>card or phone"}
    C -->|"no"| R1["Refused:<br/>unrecognized_or_inactive_card"]
    C -->|"yes"| L["BEGIN, lock the student's wallet"]
    L --> O{"This ACCOUNT already boarded<br/>this trip? (card or phone)"}
    O -->|"yes"| OUT["already_boarded:<br/>no charge, no new row"]
    O -->|"no"| BAL{"At least 1 credit?"}
    BAL -->|"no"| R2["Refused: insufficient_credits"]
    BAL -->|"yes"| IN["Tap-in: -1 credit,<br/>credit transaction at today's fare,<br/>boarding event with position"]
    IN --> E["COMMIT, then trip:passengers to maps"]
    OUT --> PU["Push the result to the account's phones"]
    R2 --> PU
    E --> PU
```

Why it's built this way:

- **The lock** makes two simultaneous taps of one student (say card and phone at once) take turns. The second sees the first's boarding and is answered `already_boarded` instead of charging again. Tested: 10 simultaneous card and phone taps gave one charge.
- **By account, not by card or phone.** An account may have one active card and one active phone, both drawing on one wallet. Keying the bucket by account means a student never pays twice for one ride.
- **The tap's own time** (from the reader's network clock, when credible) is used for the trip match, the repeat window and the stored times. A tap that waited in the queue through a dead zone is still filed under the right trip.
- **Results go to the phone, not the reader.** The reader already beeped "queued". The backend pushes the result to every phone the account is signed in on ([Push notifications](#push-notifications)), and it is in the backend log, the dashboard and the student's history.

## Every kind of item, side by side

| Item | Firmware 11 / 12.1 | Firmware 12.2 | Backend | Result |
| --- | --- | --- | --- | --- |
| **MovIO card, linked**, student has credit | Green + double beep, sends UID | Same | Card found | **Tap-in, −1 credit** (or "already on this trip", free, if the account boarded it) |
| MovIO card, linked, **no credit** | Green + double beep | Same | Card found, balance 0 | Refused: `insufficient_credits` |
| MovIO card, **unlinked or never linked** | Green + double beep | Same | No active credential | Refused: `unrecognized_or_inactive_card` |
| Same card again within the window | Green + double beep | Same | Same identifier, same trip | Ignored as a repeat (no push) |
| Same card, or the account's phone, **later on the same trip** | Green + double beep | Same | Account already boarded | `already_boarded`: free, no new row, push "Already on this trip" |
| Any card, **no trip running** | Green + double beep | Same | No trip at that time | Logged, not charged |
| **Phone, linked** to an account, unlocked | Green + double beep, sends a random UID | Green + double beep, sends **the token** | Old firmware: unknown. 12.2: phone found | Old firmware: refused. 12.2: **a boarding like a card**, in the same bucket as the account's card |
| Phone with MovIO, **not linked** | Random UID | **Red + long beep**, nothing sent (`69 85`) | — | Student should link the phone in the app |
| Phone **without MovIO** (or locked) | Random UID | Random UID (Android answers `6A 82`, or nothing) | Unknown | Refused: `unrecognized_or_inactive_card` |
| Contactless **bank card** | Its UID (often random) | SELECT fails → its UID | Unknown | Refused |
| NFC **sticker**, keyfob, other MIFARE | Its UID | Same | Unknown | Refused |
| ID card on another standard, metal, plastic | Not seen | Not seen | — | Nothing happens |
| Any item, **unit out of service** (fw12) | Red + long beep | Same | — | Nothing sent |
| Any item, **send queue full** | Red + long beep | Same | — | Nothing sent |
| Any item, unit **not registered** (waiting or removed) | Green (fw11 doesn't know) / red + long beep (fw12, nothing sent) | Same | Dropped | Nothing charged |
| Any item, unit registered but **no vehicle** | Green + double beep | Same | Dropped | Nothing charged |
| A card during a **card-reading session** (dashboard), no trip | Green + double beep | Same | Counted for the session | Never charged |
| Any card while a **trip runs** on the unit's vehicle | Green + double beep | Same (`CARD` too) | A boarding: a trip wins over card reading | Charged as usual |
| A **linked phone** during a card-reading session | Its random UID is counted (can't be linked) | **Red + long beep**, nothing sent: phones link in the app | — | Nothing |

## A card tap, step by step

```mermaid
sequenceDiagram
    autonumber
    participant S as Student
    participant R as TapTrace
    participant B as flespi broker
    participant API as Backend
    participant DB as Postgres
    participant M as Maps and dashboard
    S->>R: holds card to the lid
    R->>R: reads UID C137606A (about 20 ms)
    R-->>S: green light + quick double beep ("queued")
    R->>B: TAP,C137606A,1,7.295,5.146,9,123456,1796070000 (QoS 1)
    B->>API: events message
    API->>API: unit registered, on a vehicle, trip at that time, not a repeat
    API->>DB: BEGIN, lock wallet, already boarded? credit? debit, record boarding, COMMIT
    API-->>M: trip:passengers (count only, no names)
    API-->>S: push via FCM: "Boarded · FUTA-001, 1 credit used with your card. 4 credits left."
    Note over S,DB: Also in My trips and the wallet history
```

## One boarding per trip, and the repeat-tap window

From one account's point of view, on one trip (card and phone count as the same rider):

```mermaid
stateDiagram-v2
    [*] --> NotOnTrip
    NotOnTrip --> OnTrip: tap, has credit / -1 credit
    NotOnTrip --> NotOnTrip: tap, no credit / refused
    OnTrip --> OnTrip: any later tap, card or phone / already_boarded, free
    OnTrip --> [*]: trip ends
```

- **Flat fare, charged once per trip.** There is no tap-out (engineer's rule, 3 Dec 2026: the reader reports taps, it doesn't track who got off). A student who taps 100 times on one trip has one boarding row and one charge.
- **The bucket is per account.** Tap the phone, then the card, on the same trip: the second is `already_boarded`. Each account has at most one active card and one active phone (database indexes), and both use the same wallet.
- **"Aboard" now means "rode this trip".** `boarding_events.alighted_at` stays empty until the trip ends, so the dashboard's aboard count is the number of riders on the trip so far.
- **The repeat-tap window** (default 30 s, Dashboard › Settings) still drops a repeat of the same identifier before it reaches the database, so a card resting on the lid doesn't send a push every second. It no longer decides any charge. It compares the taps' own times and is kept in memory (resets when the backend restarts).

## Push notifications

Each tap's result reaches the student's phone through **Firebase Cloud Messaging (FCM)**, even with the app closed.

```mermaid
sequenceDiagram
    autonumber
    participant App as MovIO app
    participant API as Backend
    participant G as Google (FCM)
    participant R as TapTrace
    App->>G: after sign-in: get this phone's FCM token
    App->>API: POST /users/me/push-token {token}
    R->>API: TAP (card or phone of that account)
    API->>API: authenticateBoarding(): tap_in / already_boarded / insufficient_credits
    API->>G: signed request (service-account key), one per phone of the account
    G-->>App: notification
    Note over App: App closed: Android shows it.<br/>App open: Home shows a snackbar and the new balance
    App->>API: sign-out: DELETE /users/me/push-token
```

| Result | Title | Body |
| --- | --- | --- |
| `tap_in` | Boarded · FUTA-001 | 1 credit used with your card. 4 credits left. |
| `already_boarded` | Already on this trip · FUTA-001 | You were not charged again. 4 credits left. |
| `insufficient_credits` | Not boarded: no credits | Your card was tapped · FUTA-001, but your wallet is empty. Add Transit Credit to ride. |
| unknown card | — | Nothing: no account to tell |

- **Best effort.** The push is sent after the boarding is saved and is not awaited, so a slow or failed push never delays or undoes a tap. Without the server key (`FCM_SERVICE_ACCOUNT_JSON`) or the app's `google-services.json`, taps work and nobody is told.
- **One token per signed-in phone** (`push_tokens`). Signing in as someone else on a phone moves its token; signing out removes it; a token Google reports as gone is deleted.
- Setup: [DEPLOYMENT.md](DEPLOYMENT.md) §4.9.

## Why a phone needs a token

A MovIO card has a fixed serial number (its **UID**). The backend looks it up, and that's a card tap.

A phone can't work that way. When an Android phone acts as a card (**host card emulation, HCE**), it shows the reader a **new random UID each time** it comes near. Android does this on purpose, for privacy, and no app can change it. So the UID can't say who is tapping.

Instead:

1. When the student links the phone, the backend makes a random **token** and gives it to that phone.
2. When the phone touches a reader, the reader **asks** for MovIO's token and the phone **answers** with it.
3. The reader sends the token where a card UID would go, and the backend looks it up like a card.

## Linking a phone

The app's **tap-to-board screen** (Home › Board a trip, or Profile › Tap-to-board status) first checks the phone itself, then the account:

```mermaid
flowchart TD
    O(["Open tap-to-board"]) --> H{"NFC hardware?"}
    H -->|"no"| CARD["You'll board with a card"]
    H -->|"yes"| E{"Card emulation<br/>supported?"}
    E -->|"no"| CARD
    E -->|"yes"| ON{"NFC switched on?"}
    ON -->|"no"| TURN["Turn on NFC<br/>re-checks on return"]
    ON -->|"yes"| ASK["GET /users/me/phone"]
    ASK -->|"fails"| TRY["Couldn't check your account<br/>button: Try again"]
    ASK --> ST{"Linked phone?"}
    ST -->|"none"| NL["Not linked yet<br/>button: Link this phone"]
    ST -->|"hint matches the token here"| TP["This phone is linked<br/>buttons: Finish setup, Unlink this phone"]
    ST -->|"hint differs, or no token here"| OP["Linked to another phone<br/>buttons: Link this phone instead,<br/>Unlink the other phone"]
```

The same states, with what moves between them:

```mermaid
stateDiagram-v2
    [*] --> Checking
    Checking --> CouldNotCheck: request fails
    CouldNotCheck --> Checking: Try again
    Checking --> NotLinked: no phone on the account
    Checking --> ThisPhone: hint matches
    Checking --> OtherPhone: hint differs
    NotLinked --> ThisPhone: Link this phone
    OtherPhone --> ThisPhone: Link this phone instead
    OtherPhone --> NotLinked: Unlink the other phone
    ThisPhone --> NotLinked: Unlink this phone
```

What linking does:

```mermaid
sequenceDiagram
    autonumber
    participant U as Student
    participant App as MovIO app
    participant API as Backend
    participant DB as Postgres
    participant K as Android side
    U->>App: Link this phone
    App->>API: POST /users/me/phone (login token)
    API->>DB: BEGIN, lock the account row
    API->>DB: switch off the old phone (kept for history)
    API->>DB: insert hce_phone credential with a new token
    API->>DB: COMMIT
    API-->>App: token P3F9A...2A8C (the only time it is sent)
    App->>K: setPhoneToken (movio/nfc channel)
    K->>K: PhoneTokenStore saves it, app-private
    App-->>U: This phone is linked
```

- **"This phone" vs "another phone".** After linking, the backend never sends the token again. It only reports the **last 8 characters** (`token_hint`), and the app compares them with the token it holds. No token here (for example after reinstalling the app, which wipes it) also means "another phone".
- **One phone per account.** Linking a new phone switches the old one off at once. A card and a phone can both be active.
- **Lost phone.** From the new phone, "Unlink the other phone" switches it off without linking the new one (useful if the new phone isn't to be used for tapping).

## A phone tap, step by step (fw 12.2)

```mermaid
sequenceDiagram
    autonumber
    participant S as Student
    participant P as Phone, MovioHceService
    participant R as TapTrace
    participant API as Backend
    S->>R: holds the unlocked phone to the lid
    R->>P: detects it: random UID, SAK bit 0x20 (talking card)
    R->>P: SELECT F0 4D 4F 56 49 4F (MovIO)
    Note over P: Android starts the service by itself,<br/>even with the app closed
    P-->>R: P3F9A...2A8C + 90 00
    R-->>S: green light + double beep
    R->>API: TAP,P3F9A...2A8C,1,... over MQTT
    API->>API: exactly the card path: trip, repeat window, authenticateBoarding()
```

If the phone answers `69 85` (MovIO installed, not linked), the reader gives red + long beep and sends nothing.

## Keeping the phone link correct

A phone must never board on an account that isn't signed in on it.

| Event | What happens | Why |
| --- | --- | --- |
| **Link this phone** | New token on this phone; any older phone stops working | One phone per account |
| **Unlink this phone** / **Unlink the other phone** | Backend switches it off; on this phone the token is deleted | Opt out, or a lost phone |
| **Log out** | App unlinks on the backend (if online) and always deletes the token here. The log-out dialog says so | A phone handed to someone else mustn't keep charging this student |
| **Sign in** | If a token is stored, the app checks it against this account and deletes it unless it's the account's active one | A token left by a previous account mustn't board on the new one |
| **Session expires** (login token lasts 12 h) | Nothing: the link stays | Otherwise students would re-link twice a day |
| Linked or unlinked **from another phone** | Next time this phone opens the screen or signs in, its stale token is deleted | The old phone stops answering readers |

```mermaid
flowchart LR
    LO["Log out"] --> D1["DELETE /users/me/phone<br/>best effort"]
    LO --> C1["delete the token here<br/>always"]
    SI["Sign in"] --> Q{"token stored here?"}
    Q -->|"no"| N1["nothing"]
    Q -->|"yes"| G["GET /users/me/phone"]
    G -->|"hint matches"| K1["keep it"]
    G -->|"no phone, or another"| C2["delete the token here"]
```

Even if a stale token survives on a phone (say the sign-in check was offline), it can't board anyone: the backend accepts only **active** tokens.

## The reader–phone exchange in bytes

Readers and smart cards talk in short command/answer messages called **APDUs** (ISO 7816-4).

**The command TapTrace sends** (SELECT by name), `00A4040006F04D4F56494F00`:

| Bytes | Meaning |
| --- | --- |
| `00` | Class: plain command |
| `A4` | Instruction: SELECT |
| `04` `00` | Select by name, first match |
| `06` | Length of the name: 6 bytes |
| `F0 4D 4F 56 49 4F` | MovIO's application ID (AID): `F0` = private range, then "MOVIO" in ASCII |
| `00` | Expected answer length: any |

**The answers:**

| Answer | Comes from | Meaning | Reader should |
| --- | --- | --- | --- |
| 33 ASCII bytes `P…` + `90 00` | MovIO's service | Linked; this is the token | Queue a `TAP` with the token |
| `69 85` | MovIO's service | App installed, phone not linked | Red + long beep, send nothing |
| `6A 82` | Android itself | No app on this phone has MovIO's ID | Treat as an unknown card |
| `6D 00` | MovIO's service | A command other than our SELECT | — (never sent) |
| Nothing / error | — | Locked phone, NFC off, a bank card refusing | Treat as an unknown card |

**Why `69 85` for "not linked" and not `6A 82`:** Android answers `6A 82` itself when no installed app claims the ID. A different code lets the reader tell "a MovIO user who hasn't linked yet" (worth a red beep, so the driver can say "link your phone") from "a stranger's phone".

The ID must match in three places: `MovioHceService.AID`, `res/xml/apduservice.xml`, and the firmware.

**Why the service's category is `other`, not `payment`:** a `payment` service competes with Google Wallet for "default payment app" and the user must choose it. `other` just receives any SELECT for our ID. MovIO is a transit pass, not a bank card.

## Card-reading sessions (linking cards from the dashboard)

Cards are linked to accounts by an admin, by **reading them on a TapTrace unit** (Dashboard › Fleet › a unit › Cards). While a session is open, taps on that unit are **counted, never charged**:

```mermaid
sequenceDiagram
    autonumber
    participant A as Admin, dashboard
    participant API as Backend
    participant R as TapTrace
    A->>API: Read cards (POST /admin/enrol-sessions)
    loop three separate taps
        R->>API: TAP,61F3FFB0,...
        API-->>A: enrol:tap count 1/3, 2/3, 3/3 (private room)
    end
    A->>API: Link to @ada (POST /admin/cards)
    API->>API: 3 taps in this open session? card free? account has no card?
    API-->>A: linked, the card works at once
```

- **A trip wins.** While a trip runs on the unit's vehicle, no tap is counted for the session: every tap, `TAP` or `CARD`, is a boarding. A session can't be started during a trip.
- A `TAP` is counted only when it was made after the session began. Firmware 12's own reading mode sends `CARD` records.
- Firmware 12.2 refuses a linked phone in its reading mode (red + long beep): phones are linked by their owner in the app, never from the dashboard.
- **Starting any trip ends the session**: the reader's trip button, the dashboard Simulator, or the driver app. A trip started outside the server (`yarn trips start`) ends it the next time the dashboard reads it.
- **Phones are not linked here.** The dashboard accepts only hex card UIDs; phones link themselves from the app.

## The parts, file by file

### Reader (`firmware/src/stages/fw12_reader/`)

| File | Role |
| --- | --- |
| `nfc.cpp` | Polls the PN532, tracks arrivals and lifts (by card UID or phone token), self-heals a stuck reader. Phones: `askPhone()` sends the SELECT and checks the answer (fw 12.2) |
| `main.cpp` | What each kind of tap does: queue it, refuse a phone that isn't linked, refuse phones in card-reading mode |
| `maintenance.cpp` | The remote `nfc` check prints each arrival's kind, SAK and the phone's answer time: the bench tool for phones |
| `lib/PN532/` | Library, with MovIO changes: `lastSak()`, the target number kept after a read (needed to talk to a phone), UIDs capped at 10 bytes, a timeout for `inDataExchange()` |
| `records.cpp` | The send queue, "already waiting" check, CSV records |
| `feedback.cpp` | Lights and sounds on a timer, so reading never waits |
| `modem.cpp` | Sends records over MQTT on core 0 |

### Backend (`backend/`)

| File | Role |
| --- | --- |
| `src/features/taptrace/bridge.types.ts` | Parses records. `TAP_ID` accepts a card UID (8–20 hex) or a phone token (`P` + 32 hex) |
| `src/features/taptrace/bridge.ts` | Unit, session, vehicle, trip and repeat-window checks (`handleTap`), then the push |
| `src/features/boarding/boarding.service.ts` | `authenticateBoarding()`: the transaction in [the backend section](#what-the-backend-does-with-a-tap) |
| `src/features/boarding/boarding.model.ts` | `findActiveCredentialByUid()`: one lookup for cards and phones; `findBoardingOnTrip()`: the bucket check |
| `src/features/cards/` | Card-reading sessions, linking and unlinking cards; `endSessionsOfVehicle()` when a trip starts |
| `src/features/push/` | Push tokens (`POST`/`DELETE /users/me/push-token`), the message wording, `notifyBoarding()` |
| `src/shared/utils/fcm.ts` | Sends to FCM (HTTP v1): signs a JWT with the service-account key, swaps it for an access token, posts the message |
| `db/migrations/2026-12-03_push_tokens.sql` | The `push_tokens` table |
| `src/features/users/phone.service.ts`, `phone.model.ts` | Phone tokens: make, status, link (one transaction), unlink |
| `src/features/users/users.routes.ts` | `GET`, `POST`, `DELETE /api/v1/users/me/phone` (login required; the account always comes from the login token) |
| `db/migrations/2026-12-03_phone_credential.sql` | At most one active phone per account |

Phone API, in short ([API.md](API.md#accounts)):

| Call | Answer |
| --- | --- |
| `GET /users/me/phone` | `{"linked": true, "linked_at": "2026-12-03T10:00:00Z", "token_hint": "B7D52A8C"}` or `{"linked": false, "linked_at": null, "token_hint": null}` |
| `POST /users/me/phone` | `201`: the same fields plus `"token"`, the only time it is sent. Switches off any older phone |
| `DELETE /users/me/phone` | `200` with `linked: false`, or `404` when nothing was linked |

### App (`mobile/`)

| File | Role |
| --- | --- |
| `lib/features/nfc/screens/nfc_setup_screen.dart` | The tap-to-board screen: capability check, link card, buttons, unlink confirmation |
| `lib/features/nfc/data/phone_link_repository.dart` | Backend calls plus the Android channel: `status`, `link`, `unlink`, `forgetOnSignOut`, `reconcileAfterSignIn` |
| `lib/features/nfc/data/nfc_capability_service.dart` | NFC hardware, switch and card-emulation detection |
| `lib/features/auth/state/auth_provider.dart` | Calls the repository on log out and after sign-in; starts and stops push |
| `lib/features/notifications/push_service.dart` | Registers the phone's FCM token, removes it on sign-out, hands open-app pushes to Home |

### Android (`mobile/android/app/src/main/`)

| File | Role |
| --- | --- |
| `kotlin/com/movioapp/app/MovioHceService.kt` | Answers TapTrace: token + `90 00`, `69 85`, or `6D 00` |
| `kotlin/com/movioapp/app/PhoneTokenStore.kt` | Keeps the token in app-private storage |
| `kotlin/com/movioapp/app/MainActivity.kt` | The `movio/nfc` channel: `setPhoneToken`, `clearPhoneToken`, `phoneTokenHint`, `hasHce`, `openNfcSettings` |
| `res/xml/apduservice.xml` | Registers the ID: category `other`, `requireDeviceUnlock` |
| `AndroidManifest.xml` | Declares the service; only the system may bind to it (`BIND_NFC_SERVICE`) |
| `res/values/strings.xml` | "MovIO tap-to-board", shown in the phone's NFC settings |

**Why Kotlin stores the token, not Flutter's secure storage.** Android starts `MovioHceService` on its own when the phone touches a reader, usually with the app closed and Flutter not running. The token must be readable from plain Kotlin then. App-private storage is readable only by MovIO (Android's per-app sandbox). The token is no more secret than a card UID, which any reader can read off a card.

## Data model

```mermaid
erDiagram
    users ||--o{ nfc_credentials : "owns: 1 active card + 1 active phone"
    nfc_credentials ||--o{ boarding_events : "was tapped"
    trips ||--o{ boarding_events : has
    users ||--|| transit_wallets : has
    transit_wallets ||--o{ credit_transactions : records
```

`nfc_credentials` holds both kinds:

| Column | Card | Phone |
| --- | --- | --- |
| `credential_type` | `mifare_card` | `hce_phone` |
| `nfc_uid` | `C137606A` (UID, hex) | `P3F9A0C7E5B21D84A96F0E3C1B7D52A8C` (token) |
| `linked_by` | the admin who linked it | the student |
| `is_active`, `unlinked_at`, `unlinked_by` | unlinking keeps the row for history | same |

Rules the database enforces (partial unique indexes):

- one **active** row per identifier, card or token: `uq_nfc_credentials_active_uid`
- one active **card** per account: `uq_nfc_credentials_active_card_per_user`
- one active **phone** per account: `uq_nfc_credentials_active_phone_per_user`

A token is `P` + 32 uppercase hex characters (16 random bytes from Node's `crypto.randomBytes`). Card UIDs are hex only, so they never start with `P`, and the two can't collide.

## Security and limits

| Topic | Today | Next step |
| --- | --- | --- |
| Copying a card | A MIFARE UID can be copied onto another card | Card authentication with keys |
| Copying a phone token | Fixed token: as strong as a card UID. Another NFC device held right next to an **unlocked** linked phone could read it | Challenge–response: the reader sends a random number, the phone answers with an HMAC, the backend checks it |
| Pocketed or locked phone | Doesn't answer (`requireDeviceUnlock`) | — |
| Identifiers on the server | Stored as-is | Store a hash of phone tokens |
| Reader → broker | Plain MQTT on 2G until TLS on the modem is tested | TLS |
| Lost phone | Unlink it from a new phone (needs NFC on that phone) or link the new phone. No admin unlink for phones yet | Phones listed beside cards in the dashboard |
| Lost card | An admin unlinks it (Fleet › unit › Cards) | — |
| iPhones, phones without card emulation | Not supported; the app is Android only | The card |
| Result feedback | The reader shows "queued", not "boarded"; the result is pushed to the student's phone (FCM, best effort) | A light on the reader from the backend's answer, for students without the app |
| No tap-out | One charge per account per trip; nobody is recorded as getting off, so occupancy is "riders this trip" | Tap-out at the door, or GPS-based alighting estimates |

These belong in the report's Chapter 5 (recommendations).

## Testing

| Where | What | Result |
| --- | --- | --- |
| Card path, local | Bridge and boarding checks in the test plan (§28 concurrent taps, §30 record times, §31 readiness, §32 card sessions) | Pass (local) |
| Card path, real reader | Firmware 12 on the bench, real cards, flespi, real backend | Taps sent and received (engineer's bench log, 3 Dec 2026). A charged boarding from a real card is not yet recorded |
| Phone, backend | Test plan §44 HCE-1 to HCE-6: auth, link, re-link, 5 simultaneous links, card + phone, a second active phone refused, boarding with old / new / unlinked token, record parser | 23 checks pass (local, 3 Dec 2026) |
| Phone, app | Every screen state, unlinking this or the other phone, repository with a fake backend and a fake Android channel | 70 app tests pass |
| One boarding per trip, trip wins, push (backend) | Test plan §45 BP-1 to BP-8: 27 database checks plus an MQTT run through the built server | Pass (local, 3 Dec 2026) |
| Push on a real phone | BP-9 to BP-11 | **Not run**: needs the Firebase project and `flutter pub get` |
| Phone, real device | HCE-9 to HCE-11 | **Not run**: the Kotlin service has not been compiled yet |
| Phone at a reader | HCE-12, firmware tests H1–H7 | **Not run.** Firmware 12.2 compiles (`pio run -e fw12_reader`; the 8 other environments using the PN532 library compile too), never run on the board |

Full tables: [MovIO_Manual_Test_Plan.md](MovIO_Manual_Test_Plan.md), §44 for phones.

## Troubleshooting

| Symptom | Likely cause | Check |
| --- | --- | --- |
| Green beep but no boarding in the dashboard | No trip running, unit not ready, a repeat tap, already on this trip, unknown card, or no credit | Backend log line for the unit: it names the reason (`not charged`, `repeat tap`, `already_boarded`, `refused (insufficient_credits)`) |
| Boarded, but no notification on the phone | Notifications refused on the phone, no `google-services.json` in that build, or `FCM_SERVICE_ACCOUNT_JSON` unset/wrong on the server | Phone's app notification settings; Render log `FCM send failed`; sign out and in again to re-register the phone |
| Red + long beep on every tap | Unit out of service (firmware 12: not registered) or send queue full (no network for a long time) | Dashboard › Fleet › the unit: status and "waiting to send" |
| Nothing happens at all | Not a type A item, or the reader is stuck | Try a MovIO card; the unit screen's "card reader" tile shows checks per 10 s (0 = stuck) |
| No "Link this phone" button | No card emulation, or NFC off | The screen's capability card |
| "Couldn't check your account" | No connection, or the backend is waking up | Try again after a moment |
| "Linked to another phone" right after reinstalling | Reinstalling deletes the token here | Link this phone instead |
| Linked phone does nothing at a reader | The unit runs firmware older than 12.2; or the phone is locked or NFC is off | Dashboard › the unit › Details › firmware. The phone's NFC settings should list "MovIO tap-to-board" under card emulation |
| Linked phone is refused as unknown on the first tap, works on the next | The phone took longer than 400 ms to answer (Android was starting MovIO's service) | Remote `nfc` check: "accepts commands, no MovIO answer in N ms". If it happens often, raise `PHONE_ANSWER_TIMEOUT_MS` in `nfc.cpp` |
| A test phone sending the SELECT gets `6985` | MovIO installed, phone not linked | Link it in the app |
| …gets `6A82` | MovIO not installed on that phone, or the ID bytes are wrong | Compare with `00A4040006F04D4F56494F00` |
| Backend refuses a `P…` identifier as unrecognized | The phone was unlinked or replaced since | Open the app's tap-to-board screen (drops the stale token) and link again |

## Terms

| Term | Meaning |
| --- | --- |
| **NFC** | Near-field communication: the short-range radio used by cards and readers (13.56 MHz, a few centimetres) |
| **Type A (ISO 14443-A)** | The contactless standard TapTrace reads; MIFARE cards and phones use it |
| **UID** | An item's serial number, read by any reader. Fixed on MovIO cards, random on phones |
| **SAK** | A byte an item sends while being detected. Bit `0x20` = it accepts commands (phones, bank cards); MIFARE Classic doesn't |
| **HCE** | Host card emulation: Android software that lets a phone act as a contactless card |
| **APDU** | One command or answer in a smart-card conversation (ISO 7816-4) |
| **AID** | Application ID: which app a SELECT is for. MovIO's is `F04D4F56494F` |
| **ISO-DEP / RATS** | The protocol that carries APDUs (ISO 14443-4), and the step that opens it; the PN532 does RATS itself |
| **`90 00`** | The standard "OK" ending of an answer |
| **Token** | MovIO's identifier for a linked phone: `P` + 32 hex characters |
| **Repeat-tap window** | Seconds during which a second tap of the same identifier on the same trip is ignored (default 30) |
| **Card-reading session** | A few minutes in which a unit's taps are counted for linking cards, never charged |

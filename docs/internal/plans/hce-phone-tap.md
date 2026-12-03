# Firmware requirements: reading a linked phone (HCE)

How the whole tap path works, with diagrams: [../../TAPPING.md](../../TAPPING.md). This file is the firmware's to-do list.

Written 3 Dec 2026. The backend and the app are built (branch `feat/hce-phone-link`); this is
what TapTrace must do so a phone tap resolves to the person. **Not built in firmware yet.**

## Why the UID isn't enough

An Android phone acting as a card shows a **new random 4-byte UID every time it enters the
field** (its first byte is usually `0x08`, the ISO 14443-3 mark for a random UID). So the
reader must ask the phone who it is. The app answers with a token the backend gave it.

## The exchange (one per arrival)

```
 TapTrace (PN532)                                   Phone (MovioHceService.kt)
 InListPassiveTarget (106 kbps type A)  ─────────▶  answers with a random UID, SAK has bit 0x20
 (the PN532 sends RATS itself for an ISO-DEP target)
 InDataExchange: SELECT AID              ─────────▶
   00 A4 04 00 06 F0 4D 4F 56 49 4F 00
                                         ◀─────────  "P0123…CDEF" (33 ASCII bytes) 90 00   = linked
                                         ◀─────────  69 85                                 = MovIO app installed, phone not linked
                                         ◀─────────  6A 82 (from Android itself)           = no MovIO app on this phone
                                         (error / timeout)                                 = not a phone, or locked
```

AID `F04D4F56494F` = `F0` (proprietary) + "MOVIO". It must match `MovioHceService.AID` and
`mobile/android/app/src/main/res/xml/apduservice.xml`.

## Requirements

1. **Detect an ISO-DEP target.** Keep the SAK (SEL_RES) byte from `InListPassiveTarget`'s answer:
   bit `0x20` set = ISO 14443-4 (phone, or a DESFire-type card). The library in `firmware/lib/PN532`
   reads it but doesn't return it; add a getter (smallest change) rather than parsing twice.
   MIFARE Classic cards (SAK `0x08`) skip steps 2–3, so card taps are unchanged.
2. **SELECT the MovIO AID** with `nfc.inDataExchange()` (already in the library, uses the
   target just listed). The answer must be 33 bytes matching `P[0-9A-F]{32}` followed by `90 00`;
   anything else = not a MovIO phone.
3. **Record:** the token goes in the uid field of the normal record:
   `TAP,P0123456789ABCDEF0123456789ABCDEF,<trip>,<lat>,<lng>,<sats>,<uptime>[,<ts>]`.
   The bridge already accepts it (`bridge.types.ts`, `TAP_ID`). In enrol mode a phone gives a
   `CARD` with the token; the dashboard can't link it (phones link from the app), which is fine.
4. **Answers:**
   - `69 85`: red + long beep (same as "could not be added"). Serial: `[NFC] phone: MovIO app not linked`. Nothing is queued.
   - `6A 82`, no answer, or anything else: treat as an unknown card and send the random UID as today (it never matches anyone, the backend logs and refuses it). Simpler than inventing a new case.
5. **Presence / "one event per arrival".** Track the phone by its **token**, not its UID. The
   random UID may change between checks while the phone stays on the lid (each
   `InListPassiveTarget` may re-activate it). Requirement: the same token is not queued again
   until it has been missed for the usual 3 checks + 400 ms. The existing "already waiting in
   the queue" rule must compare tokens too.
6. **Speed:** budget ≤ 60 ms extra per phone arrival (RATS + SELECT at 106 kbps). Measure it with
   the existing read-time print; cards must stay at ~17–21 ms per check.
7. **Never wait on the network** (two-task rule): the exchange is on core 1 like the UID read.
8. **`03n_nfc_lab`:** optional `p` key that runs steps 1–2 on the next arrival and prints SAK,
   the answer bytes and the time taken. It is the bench tool for this work.

## Bench tests (in order, one change at a time)

| # | Do | Expect |
| --- | --- | --- |
| H1 | Second phone with an app that can send a raw APDU to an ISO-DEP tag (not checked which free app does this well; confirm before relying on one): `00A4040006F04D4F56494F00` to the linked phone (unlocked) | 33 characters starting `P` + `9000` |
| H2 | Same with the phone **locked** | No answer (requireDeviceUnlock) |
| H3 | Same after **Unlink this phone** in the app | `6985` |
| H3b | Same on a phone **without** MovIO | `6A82` (Android's own answer) |
| H4 | `03n_nfc_lab` + `p`, phone on the lid | SAK has `0x20`; the token printed; time per exchange |
| H5 | MIFARE card on `03n_nfc_lab` | Unchanged read time; no SELECT attempted |
| H6 | Firmware with this change, trip running, linked phone with credit | Backend log: tap-in for that account; −1 credit |
| H7 | Leave the phone resting 10 s | One `TAP` only |

## Known limits (Chapter 5)

- The token is fixed, so it is no stronger than a card UID: another NFC phone held next to an
  **unlocked** linked phone could read it. Upgrade: challenge-response (reader sends a random
  number, phone returns an HMAC, backend checks it).
- Some phones (Samsung notably) need to be held a moment longer; HCE also needs NFC on and the
  screen unlocked.
- iPhones are out of scope (the app is Android only).

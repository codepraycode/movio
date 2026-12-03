// PN532 card reader: start-up, speed self-tuning, card presence and self-healing.
#pragma once
#include <Arduino.h>

void nfcBegin(); // start the PN532 (retries until it answers), then tune its speed (cards away)

// Try a few speed settings with no card present and keep the fastest that works. With a command
// id (remote `retune`), every printed line also goes to the console (diag) under that id.
void tuneNfc(const char *diagId = nullptr);

// What arrived on the lid. A phone can't be known by its UID (Android makes up a new one on every
// tap), so the reader asks a phone for its MovIO token instead (docs/TAPPING.md).
enum TapKind
{
    TAP_CARD,             // a card (or anything that isn't a linked MovIO phone): id = its UID in hex
    TAP_PHONE,            // a linked MovIO phone: id = its token, "P" + 32 hex
    TAP_PHONE_NOT_LINKED, // MovIO app on the phone, but not linked to an account: id = its UID
};

struct NfcTap
{
    String id;        // what goes in the record: card UID or phone token
    TapKind kind;
    uint32_t readMs;  // the card check that found it
    uint32_t phoneMs; // the SELECT exchange (0 = none: not an item that accepts commands)
    uint8_t sak;      // the item's SAK byte; bit 0x20 = accepts commands (phones, bank cards)
};

// One card check (~20 ms). Returns true when something has just ARRIVED (an item resting on the
// lid is not a new tap) and fills `tap`. Restarts the PN532 by itself if checks stall.
bool nfcPoll(NfcTap &tap);

// Figures for health and the checks
uint32_t nfcChecksLast10s(); // card checks in the last full 10 s window (0 = stuck)
uint32_t nfcReadsLast10s();  // reads in that window
uint32_t nfcRestarts();      // PN532 restarts since start-up (self-healing)
int nfcCardsPresent();       // cards in range right now

// Called when a card (or phone) is lifted away (used by the NFC check): how long it was there and how many
// checks saw it, out of the checks made while it was there.
extern void (*nfcOnLeave)(const char *uid, unsigned long dwellMs, uint32_t seen, uint32_t checks);

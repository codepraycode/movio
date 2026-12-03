// PN532 card reader: start-up, speed self-tuning, card presence and self-healing.
#pragma once
#include <Arduino.h>

void nfcBegin(); // start the PN532 (retries until it answers), then tune its speed (cards away)

// Try a few speed settings with no card present and keep the fastest that works. With a command
// id (remote `retune`), every printed line also goes to the console (diag) under that id.
void tuneNfc(const char *diagId = nullptr);

// One card check (~20 ms). Returns true when a card has just ARRIVED (a card resting on the lid
// is not a new tap); `uid` is then its UID in uppercase hex and `pollMs` how long the read took.
// Restarts the PN532 by itself if checks stall.
bool nfcPoll(String &uid, uint32_t &pollMs);

// Figures for health and the checks
uint32_t nfcChecksLast10s(); // card checks in the last full 10 s window (0 = stuck)
uint32_t nfcReadsLast10s();  // reads in that window
uint32_t nfcRestarts();      // PN532 restarts since start-up (self-healing)
int nfcCardsPresent();       // cards in range right now

// Called when a card is lifted away (used by the NFC check): how long it was there and how many
// checks saw it, out of the checks made while it was there.
extern void (*nfcOnLeave)(const char *uid, unsigned long dwellMs, uint32_t seen, uint32_t checks);

// Remote checks and the health report (plan step F4, CLAUDE.md §9.2).
//
// Commands arrive on .../cmd as "<id> <command> [args]"; every answer goes to .../diag as
// "<id> <text>": first "<id> ok" (or "<id> err <why>"), then output lines, then "<id> done".
// Lines nobody asked for use the id "-".
//
//   status          one line: firmware, uptime, state, queue, signal, GPS, NFC, last restart
//   gps [min]       GPS check (lights and sounds of 05f_gps_field + the 04w wiggle alarms), lines every 10 s
//   nfc [min]       NFC check (as 03n_nfc_lab): each card arrival / leave, a line every 10 s
//   test            green, red, white, then each sound, once (someone at the box confirms)
//   retune          NFC speed self-tuning again (cards away), table sent to the console
//   enrol [min]     card reading for linking cards: each arrival is sent as CARD (never charged)
//   set loc <s>     location interval 5-300 s, saved (the backend's next config wins)
//   stop            end the running check
//   restart         answer ok, send what is waiting, then restart
//
// Checks (gps, nfc, test, retune, enrol) are refused while a trip runs and when another check is
// running; they end by themselves after their minutes (default 10). Starting a trip ends a check,
// so a running check can never swallow real boardings. Card reading never stops in any mode.
#pragma once
#include <Arduino.h>

enum Mode : uint8_t
{
    MODE_NONE,
    MODE_GPS,
    MODE_NFC,
    MODE_TEST,
    MODE_ENROL,
};
extern volatile Mode mode;

// GPS check figures, shown by the LED timer (feedback.cpp)
extern volatile int gpsMaxInView;
extern volatile bool gpsFixNow, gpsHadFix, gpsNoData;

void handleCommand(const char *text);          // a message from .../cmd
void maintenanceLoop();                        // call every loop(): health timer, check timers, restart
void endCheck(const char *why);                // end the running check (e.g. a trip starts)
struct NfcTap;
void checkTap(const NfcTap &tap); // a card or phone arrived during a GPS or NFC check

// Send one console line "<id> <text>" (also printed on serial). Dropped, and counted, if the
// line queue is full.
void diagSend(const char *id, const char *fmt, ...);
const char *modeCmdId(); // id of the command that started the running check

// TapTrace 12 - things every part of the reader needs: pins, timings, and the little shared state.
// Each part lives in its own file:
//   main.cpp      setup() and loop(): button, taps, location timer (core 1)
//   nfc.*         PN532: start, self-tuning, card presence, self-healing
//   feedback.*    buzzer sounds and LEDs (all on timers, never waiting)
//   records.*     the send queue and the CSV record lines
//   modem.*       SIM7070G task: network, MQTT, publishing, receiving config/cmd (core 0)
//   registration.*  what the backend says about this unit (config), kept in flash
//   maintenance.*   remote checks (cmd -> diag) and the health report
#pragma once
#include <Arduino.h>
#include <TinyGPSPlus.h>

extern const char *FW_VERSION;

// ---------- pins (CLAUDE.md §5.2) ----------
constexpr int SDA_PIN = 21, SCL_PIN = 22;
constexpr int LED_GREEN = 26, LED_RED = 27, LED_STATUS = 14, BUZZER = 4, BUTTON = 13;
constexpr int MODEM_RX = 32, MODEM_TX = 33, PWRKEY = 25;
constexpr int GPS_RX = 16, GPS_TX = 17;

// ---------- timings ----------
constexpr unsigned long LOCATION_EVERY_MS = 5000; // default; the backend's config `loc_s` replaces it
constexpr unsigned long HEARTBEAT_MS = 200; // white LED blink-off after a LOCATION with a fix was sent

// ---------- shared state ----------
// volatile: written on one core (or a timer) and read on another.
extern TinyGPSPlus gps;                    // fed and read on core 1 only
extern TinyGPSCustom satsInView;           // satellites in view (from $GPGSV)
extern unsigned long gpsLastCharAt;        // last byte from the GPS module (no data = wiring/power)
extern unsigned long firstFixAt;           // millis() of the first fix since start-up, 0 = none yet
extern const char *resetShort;             // last restart reason, short (health "rst")
extern uint32_t brownoutCount;             // brownouts counted in flash (health "bo")
extern volatile bool tripActive;           // trip button state
extern volatile bool fixOk;                // GPS has a fresh fix
extern volatile bool netUp;                // MQTT session is up (modem task)
extern volatile bool whiteBlinking;        // white LED is in its "sent" blink-off
extern volatile unsigned long whiteBackOnAt;

// ---------- network time (F5) ----------
// The modem task reads the network's clock (AT+CCLK?) after each registration; records are
// stamped with it when they are MADE, so a record that waits in the queue keeps its real time.
void clockSet(uint32_t unixNow);  // modem task: "it is unixNow seconds (UTC) right now"
uint32_t clockNow();              // unix seconds, or 0 if the network time is not known yet

// ---------- trip kept in flash (F5) ----------
// A power cut mid-trip must not end the trip: the state is saved on every change and restored
// at start-up (TRIP_START is sent again; the backend ignores a start while one is running).
void saveTrip(bool on);

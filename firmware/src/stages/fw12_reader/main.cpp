// TapTrace 12 - Reader CLOUD. Starts as firmware 11.1 ("let the tap tap, let the trace trace") split
// into files; later steps add what the backend tells the unit (docs/internal/plans/finish-line.md §3).
// The reader only DETECTS and SENDS. Every verdict (credits, trip running, duplicates, refusals)
// belongs to the backend.
//   loop()     (core 1): card reader, button, GPS, lights, buzzer -> records into the send queue
//   modemTask  (core 0): SIM7070G on, register, data, MQTT, publish queued records one by one
// Tap feedback - the only question the reader answers is "is this card in the send queue?":
//   GREEN + fast double beep = yes (just added, or already waiting there)
//   RED   + long beep        = no, it could not be added (something is wrong, e.g. queue full)
// White LED (driver): off = no trip; fast flash = no GPS fix; steady with a short blink-off =
// a LOCATION with a fix was SENT. Trip button: 1 beep = trip started, 3 beeps = trip ended.
// Registration (from the backend's retained `config`, kept in flash):
//   out of service (waiting / removed): taps and the button give RED + long beep, nothing is sent;
//     white LED: two short blinks every 2 s
//   registered but not ready (no vehicle or driver): the button gives RED + long beep and starts no
//     trip; taps are still sent (e.g. for card reading from the dashboard)
// Remote checks and health: maintenance.h.
#include <Arduino.h>
#include <Preferences.h>
#include <esp_system.h>
#include "shared.h"
#include "feedback.h"
#include "nfc.h"
#include "records.h"
#include "modem.h"
#include "registration.h"
#include "maintenance.h"
#include "watch.h"

const char *FW_VERSION = "12.3"; // 12.3: network time on records, trip kept over a restart, location slot (F5)

TinyGPSPlus gps;
TinyGPSCustom satsInView(gps, "GPGSV", 3);
unsigned long gpsLastCharAt = 0, firstFixAt = 0;
const char *resetShort = "other";
uint32_t brownoutCount = 0;
static HardwareSerial GPS(2);
volatile bool tripActive = false, fixOk = false, netUp = false;
volatile bool whiteBlinking = false;
volatile unsigned long whiteBackOnAt = 0;

static bool lastBtn = HIGH;
static unsigned long nextLocAt = 0;

static void feedGps()
{
    while (GPS.available())
    {
        char c = GPS.read();
        gps.encode(c);
        gpsWatchByte(c);
        gpsLastCharAt = millis();
    }
}

// ---------- why did the ESP32 last restart? ----------
// Saved in flash (survives power-off), so it can be read later without a laptop attached.
// A BROWNOUT means the 5 V supply dipped too low (e.g. when the SIM7070G transmits on a shared
// power bank). Power-on = power was fully removed, or EN/reset was pressed.
// Short names for the health report (the backend takes up to 24 characters)
static const char *resetShortName(esp_reset_reason_t r)
{
    switch (r)
    {
    case ESP_RST_POWERON:
        return "power-on";
    case ESP_RST_BROWNOUT:
        return "brownout";
    case ESP_RST_SW:
        return "software";
    case ESP_RST_PANIC:
        return "crash";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:
        return "watchdog";
    default:
        return "other";
    }
}

static const char *resetName(esp_reset_reason_t r)
{
    switch (r)
    {
    case ESP_RST_POWERON:
        return "power-on (power removed, or EN pressed)";
    case ESP_RST_BROWNOUT:
        return "BROWNOUT (supply dipped too low)";
    case ESP_RST_SW:
        return "software restart";
    case ESP_RST_PANIC:
        return "crash (panic)";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:
        return "watchdog";
    default:
        return "other";
    }
}

static void reportLastReset()
{
    esp_reset_reason_t why = esp_reset_reason();
    Preferences p;
    p.begin("boot", false);
    if (digitalRead(BUTTON) == LOW)
    { // hold the trip button while powering on = clear counters
        p.clear();
        Serial.println("[BOOT] counters cleared (button held at start-up)");
    }
    uint32_t boots = p.getUInt("boots", 0) + 1;
    uint32_t brownouts = p.getUInt("brownouts", 0) + (why == ESP_RST_BROWNOUT ? 1 : 0);
    p.putUInt("boots", boots);
    p.putUInt("brownouts", brownouts);
    p.end();
    resetShort = resetShortName(why);
    brownoutCount = brownouts;
    Serial.printf("[BOOT] last restart: %s | starts: %u | brownouts: %u\n", resetName(why), (unsigned)boots, (unsigned)brownouts);
    if (why == ESP_RST_BROWNOUT)
    { // visible without a laptop: 3 slow red flashes at start-up
        for (int i = 0; i < 3; i++)
        {
            digitalWrite(LED_RED, HIGH);
            delay(300);
            digitalWrite(LED_RED, LOW);
            delay(300);
        }
    }
}

void saveTrip(bool on)
{
    Preferences p;
    p.begin("trip", false);
    p.putBool("on", on);
    p.end();
}

// A trip that was running when the power went: carry on with it (only if the unit may still run
// trips). TRIP_START is sent again; the backend ignores it if the trip is still open.
static void restoreTrip()
{
    Preferences p;
    p.begin("trip", true);
    bool wasOn = p.getBool("on", false);
    p.end();
    if (!wasOn)
        return;
    if (!inService() || !unitReady)
    {
        Serial.println("[BOOT] a trip was running before the restart, but the unit can't run trips now: not resumed");
        saveTrip(false);
        return;
    }
    tripActive = true;
    report("TRIP_START");
    nextLocAt = millis() + locationEveryMs;
    Serial.println("[BOOT] trip resumed after the restart");
}

// Red + long beep: "no" to the button or a tap. Same as a tap that could not be queued.
static void refuse() { showTap(false); }

// Trip button pressed: start or end a trip.
static void onTripButton()
{
    if (!inService())
    {
        Serial.println("[CFG] trip button ignored: unit is out of service");
        refuse();
        return;
    }
    if (!tripActive && !unitReady)
    { // the backend would refuse the trip anyway; say so here instead of starting a trip it drops
        Serial.println("[CFG] trip not started: unit not ready (needs a vehicle with a driver on the dashboard)");
        refuse();
        return;
    }
    if (!tripActive)
        endCheck("a trip started"); // a check must never swallow real boardings
    tripActive = !tripActive;
    saveTrip(tripActive);
    report(tripActive ? "TRIP_START" : "TRIP_END");
    nextLocAt = millis() + locationEveryMs;
    whiteBlinking = false;
    play(tripActive ? SND_START : SND_END); // 3 beeps at the end, not 2, so it can't be confused with a tap
}

void setup()
{
    // FIRST: hold PWRKEY's transistor off. Until this line runs, GPIO25 floats, and noise could
    // switch the transistor on; the module toggles only if PWRKEY is held > ~1 s, so keeping this
    // floating window short (no delay before it) means a restart can't switch the module off.
    // (A 10 kOhm base-emitter resistor is the hardware fix, planned for the soldered build.)
    pinMode(PWRKEY, OUTPUT);
    digitalWrite(PWRKEY, LOW);
    Serial.begin(115200);
    delay(1000);
    feedbackBegin();
    pinMode(BUTTON, INPUT_PULLUP);
    reportLastReset();

    GPS.setRxBufferSize(1024);
    GPS.begin(9600, SERIAL_8N1, GPS_RX, GPS_TX);

    Serial.printf("=== TapTrace %s: reader CLOUD ===\n", FW_VERSION);
    registrationBegin(); // before the modem starts, so a config can't arrive first
    recordsBegin();
    modemStart();

    nfcBegin();
    Serial.println("EVENT,uid,trip,lat,lng,sats,uptime_ms,ts   ([NET] lines = network status)");
    restoreTrip();
    startStatusLed();
    play(SND_START);
}

void loop()
{
    feedGps();
    fixOk = gps.location.isValid() && gps.location.age() < 3000;

    // ---- trip button (debounced) ----
    bool b = digitalRead(BUTTON);
    if (b != lastBtn)
    {
        delay(30);
        b = digitalRead(BUTTON);
        if (b != lastBtn)
        {
            lastBtn = b;
            if (b == LOW)
                onTripButton();
        }
    }

    // ---- messages from the backend (received by the modem task) ----
    Inbound in;
    while (xQueueReceive(inQ, &in, 0) == pdTRUE)
    {
        if (in.isConfig)
            applyConfig(in.payload);
        else
            handleCommand(in.payload);
    }

    // ---- a new tap: queue it and say so ----
    NfcTap tap;
    if (nfcPoll(tap))
    {
        const String &uid = tap.id; // card UID, or a linked phone's token
        if (tap.kind == TAP_PHONE)
            Serial.printf("[NFC] phone read in %u ms, answered in %u ms\n", (unsigned)tap.readMs, (unsigned)tap.phoneMs);
        else
            Serial.printf("[NFC] card read in %u ms\n", (unsigned)tap.readMs);
        if (mode == MODE_GPS || mode == MODE_NFC)
            checkTap(tap); // a check: the card is read, not sent
        else if (tap.kind == TAP_PHONE_NOT_LINKED)
        { // the MovIO app is on this phone but it isn't linked: nobody to charge. The red light
          // tells the driver "ask them to link the phone in the app".
            Serial.printf("PHONE_NOT_LINKED,%s\n", uid.c_str());
            refuse();
        }
        else if (!inService())
        {
            Serial.printf("TAP_REFUSED_OUT_OF_SERVICE,%s\n", uid.c_str());
            refuse();
        }
        else if (mode == MODE_ENROL)
        { // reading cards for linking: sent as CARD, never charged
            if (tap.kind == TAP_PHONE)
            { // phones are linked by their owner in the app, never from the dashboard
                Serial.printf("CARD_REFUSED_PHONE,%s\n", uid.c_str());
                refuse();
            }
            else if (queueTap(uid, "CARD"))
                showCard();
            else
                refuse();
        }
        else
            showTap(queueTap(uid));
    }

    feedGps();
    if (fixOk && firstFixAt == 0)
        firstFixAt = millis();
    watchLoop();
    maintenanceLoop();

    // ---- location every loc_s seconds (default 5) while a trip runs ----
    if (tripActive && (long)(millis() - nextLocAt) >= 0)
    {
        nextLocAt += locationEveryMs;
        if ((long)(millis() - nextLocAt) >= 0)
            nextLocAt = millis() + locationEveryMs;
        report("LOCATION");
    }
}

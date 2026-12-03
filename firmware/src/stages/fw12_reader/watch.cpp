#include "watch.h"
#include "shared.h"
#include "feedback.h"
#include "maintenance.h"
#include "modem.h"
#include <stdarg.h>

// ---------- GPS ----------
volatile unsigned long gpsRestarts = 0, gpsDataLosses = 0, gpsReports = 0;
volatile bool gpsDataLost = false;

static char line[90]; // the sentence being received (longer ones are cut; we only look at the start)
static int lineLen = 0;
// When loop() first ran. Setup takes seconds (NFC tuning), so the GPS's normal power-on banner can wait
// in the receive buffer until then; anything in the first 3 s after this is still start-up.
static unsigned long watchStartedAt = 0;

static void onSentence()
{
    line[lineLen] = 0;
    if (strncmp(line, "$GPRMC", 6) == 0)
    { // one normal report per second
        gpsReports++;
    }
    else if (strstr(line, "u-blox ag"))
    { // the GPS just (re)started
        if (watchStartedAt == 0 || millis() - watchStartedAt < 3000)
            return;
        gpsRestarts++;
        Serial.printf("[GPS] !!! GPS RESTARTED (#%lu) - its power dipped\n", gpsRestarts);
        if (mode == MODE_GPS)
        {
            diagSend(modeCmdId(), "!!! GPS RESTARTED (#%lu) - its power dipped. What was just touched?", gpsRestarts);
            play(SND_ALARM); // one long low beep + red for 3 s, as 05f
            redFlash(3000);
        }
    }
}

void gpsWatchByte(char c)
{
    if (c == '\n')
    {
        onSentence();
        lineLen = 0;
    }
    else if (c == '$')
    { // a new sentence always starts here, even if the last one lost its end
        line[0] = c;
        lineLen = 1;
    }
    else if (c != '\r' && lineLen < (int)sizeof(line) - 1)
        line[lineLen++] = c;
}

static void gpsDataStep()
{
    unsigned long quiet = millis() - gpsLastCharAt;
    if (!gpsDataLost && quiet > 3000) // 3 s, as 05f
    {
        gpsDataLost = true;
        gpsDataLosses++;
        Serial.printf("[GPS] !!! NO DATA from the GPS (#%lu) - power or the GPS TX -> G16 wire\n", gpsDataLosses);
        if (mode == MODE_GPS)
        {
            diagSend(modeCmdId(), "!!! NO DATA from the GPS (#%lu) - power or the GPS TX -> G16 wire", gpsDataLosses);
            play(SND_ALARM3); // three short low beeps, as 05f (low pitch: never confused with the fix beeps)
        }
    }
    else if (gpsDataLost && quiet < 100)
    {
        gpsDataLost = false;
        Serial.println("[GPS] data back");
        if (mode == MODE_GPS)
            diagSend(modeCmdId(), "GPS data back");
    }
}

// ---------- NFC ----------
void watchNfc(bool alarm, const char *fmt, ...)
{
    if (mode != MODE_NFC)
        return; // nfc.cpp prints it on serial and counts it either way
    char text[160];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(text, sizeof(text), fmt, ap);
    va_end(ap);
    diagSend(modeCmdId(), "%s%s", alarm ? "!!! " : "", text);
    if (alarm)
    {
        play(SND_ALARM);
        redFlash(1000);
    }
}

// ---------- modem (events come from the modem task on core 0; lines and sounds are made here) ----------
static void modemStep()
{
    static bool wasUp = false;
    static unsigned long reportedDrops = 0;
    if (modemPowerFlag)
    {
        modemPowerFlag = false;
        Serial.printf("[NET] !!! modem restarted or was found off (#%lu)\n", modemPowerEvents);
        // The modem has no check of its own: during any check it beeps (someone may be at the box,
        // wiggling wires), and its line goes out as "-" so the check's own console stays about its part.
        diagSend("-", "!!! modem restarted or was found off (#%lu) - its 5 V supply or the PWRKEY wire", modemPowerEvents);
        if (mode != MODE_NONE)
            play(SND_ALARM);
    }
    if (netUp && !wasUp && netDrops != reportedDrops)
    { // back after a drop (not the first connection after start-up)
        reportedDrops = netDrops;
        diagSend("-", "back online after %lu s offline: %s (since start-up: %lu drops, %lu modem restarts)",
                 (millis() - netDownAt) / 1000, netDropWhy, netDrops, modemPowerEvents);
    }
    wasUp = netUp;
}

void watchLoop()
{
    if (watchStartedAt == 0)
        watchStartedAt = millis();
    modemStep();
    if (millis() - watchStartedAt < 3000)
        return; // give the GPS time to start talking after power-on
    gpsDataStep();
}

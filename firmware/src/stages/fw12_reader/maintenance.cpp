#include "maintenance.h"
#include "shared.h"
#include "feedback.h"
#include "nfc.h"
#include "records.h"
#include "modem.h"
#include "registration.h"
#include "watch.h"
#include <stdarg.h>

volatile Mode mode = MODE_NONE;
volatile int gpsMaxInView = 0;
volatile bool gpsFixNow = false, gpsHadFix = false, gpsNoData = true;

static char modeId[12] = "";           // id of the command that started the running check
static unsigned long modeEndsAt = 0;   // when it switches itself off
static unsigned long nextLineAt = 0;   // its next 10-second line
static unsigned long nextHealthAt = 0; // next health report
static unsigned long diagDropped = 0;  // console lines lost because the queue was full

static bool gpsFirstFixDone = false; // GPS check: first-fix beeps played
static unsigned long gpsNextBeepAt = 0;
static int testStep = 0; // test: which light or sound comes next
static unsigned long testNextAt = 0;
static bool restartPending = false; // restart: waiting for the "ok" (and records) to be sent
static unsigned long restartAskedAt = 0;
static unsigned long gpsReportsAtLine = 0, gpsBadAtLine = 0; // GPS check: counts at the last 10 s line

// GPS check results, as 05f_gps_field's run summary (sent when the check ends).
static unsigned long gpsCheckFrom = 0;    // when the check started
static unsigned long gpsCheckFixAt = 0;   // first fix seen during the check (0 = none)
static bool gpsFixAtStart = false;        // the GPS already had a fix when the check started
static int gpsMaxUsed = 0;
static float gpsBestHdop = 99.9;
static double gpsFixLat = 0, gpsFixLng = 0;
static unsigned long gpsRestartsFrom = 0, gpsLossesFrom = 0; // counts when the check started

const char *modeCmdId() { return modeId; }

static const char *modeName(Mode m)
{
    switch (m)
    {
    case MODE_GPS:
        return "gps";
    case MODE_NFC:
        return "nfc";
    case MODE_TEST:
        return "test";
    case MODE_ENROL:
        return "enrol";
    default:
        return "normal";
    }
}

void diagSend(const char *id, const char *fmt, ...)
{
    char text[228]; // + "<id> " fits Outbound.text (240)
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(text, sizeof(text), fmt, ap);
    va_end(ap);
    Serial.printf("[DIAG] %s %s\n", id, text);
    Outbound o;
    o.isHealth = false;
    snprintf(o.text, sizeof(o.text), "%s %s", id, text);
    if (xQueueSend(ctlQ, &o, 0) != pdTRUE)
        diagDropped++;
}

// ---------- health: every 60 s and right after connect ----------
// {"up":s,"csq":n,"fix":0|1,"sats":n,"hdop":x,"nfc":n,"q":n,"trip":0|1,"rst":"...","bo":n,"mode":"..."}
static void sendHealth()
{
    Outbound o;
    o.isHealth = true;
    int n = snprintf(o.text, sizeof(o.text), "{\"up\":%lu,\"csq\":%d,\"fix\":%d,\"sats\":%u",
                     millis() / 1000, csqNow, fixOk ? 1 : 0, gps.satellites.isValid() ? (unsigned)gps.satellites.value() : 0);
    if (gps.hdop.isValid()) // no HDOP yet: leave the field out rather than send a made-up value
        n += snprintf(o.text + n, sizeof(o.text) - n, ",\"hdop\":%.2f", gps.hdop.hdop() > 99.99 ? 99.99 : gps.hdop.hdop());
    // The backend knows only normal / gps / nfc; test and card reading count as normal.
    const char *healthMode = (mode == MODE_GPS || mode == MODE_NFC) ? modeName(mode) : "normal";
    snprintf(o.text + n, sizeof(o.text) - n, ",\"nfc\":%u,\"q\":%u,\"trip\":%d,\"rst\":\"%s\",\"bo\":%u,\"mode\":\"%s\"}",
             (unsigned)nfcChecksLast10s(), (unsigned)uxQueueMessagesWaiting(outQ), tripActive ? 1 : 0, resetShort,
             (unsigned)brownoutCount, healthMode);
    Serial.printf("[HEALTH] %s\n", o.text);
    if (xQueueSend(ctlQ, &o, 0) != pdTRUE)
        Serial.println("[HEALTH] line queue full - report skipped");
}

static void sendStatusLine(const char *id)
{
    diagSend(id, "fw %s, up %lu s, %s%s, trip %s, queue %u, signal %d, sats %u used / %d seen, hdop %s, fix %s, "
                 "GPS restarts %lu, GPS data losses %lu, connection drops %lu, modem restarts %lu, nfc %u checks per 10 s, PN532 restarts %u, last restart %s, brownouts %u, "
                 "lines dropped %lu, records dropped %lu",
             FW_VERSION, millis() / 1000, inService() ? "registered" : (regState == REG_REMOVED ? "removed" : "waiting"),
             inService() ? (unitReady ? " ready" : " not ready") : "", tripActive ? "yes" : "no",
             (unsigned)uxQueueMessagesWaiting(outQ), csqNow, gps.satellites.isValid() ? (unsigned)gps.satellites.value() : 0,
             satsInView.isValid() ? atoi(satsInView.value()) : 0,
             gps.hdop.isValid() ? String(gps.hdop.hdop(), 1).c_str() : "-", fixOk ? "yes" : "no",
             gpsRestarts, gpsDataLosses, netDrops, modemPowerEvents, (unsigned)nfcChecksLast10s(), (unsigned)nfcRestarts(), resetShort, (unsigned)brownoutCount, diagDropped, droppedCount);
}

// ---------- starting and ending a check ----------
static void startCheck(const char *id, Mode m, int minutes)
{
    strncpy(modeId, id, sizeof(modeId) - 1);
    modeId[sizeof(modeId) - 1] = 0;
    mode = m;
    modeEndsAt = millis() + (unsigned long)minutes * 60000UL;
    nextLineAt = millis();
}

// The GPS check's result, as the PREVIOUS RUN summary of 05f_gps_field.
static void gpsCheckSummary()
{
    unsigned long ranS = (millis() - gpsCheckFrom) / 1000;
    char first[64];
    if (gpsFixAtStart)
        snprintf(first, sizeof(first), "already had a fix at the start");
    else if (gpsCheckFixAt)
        snprintf(first, sizeof(first), "first fix %lu s into the check", (gpsCheckFixAt - gpsCheckFrom) / 1000);
    else
        snprintf(first, sizeof(first), "NO fix");
    diagSend(modeId, "RESULT after %lu s: %s; most satellites in view %d, most used %d, best hdop %.1f", ranS, first,
             gpsMaxInView, gpsMaxUsed, gpsBestHdop);
    if (gpsCheckFixAt || gpsFixAtStart)
        diagSend(modeId, "RESULT position %.6f,%.6f", gpsFixLat, gpsFixLng);
    unsigned long rs = gpsRestarts - gpsRestartsFrom, dl = gpsDataLosses - gpsLossesFrom;
    diagSend(modeId, "RESULT power: GPS restarts %lu, GPS data lost %lu%s", rs, dl,
             rs || dl ? " - power or wiring problem: it can stop a fix whatever the sky" : " (0 and 0 = power was clean)");
}

void endCheck(const char *why)
{
    if (mode == MODE_NONE)
        return;
    if (mode == MODE_GPS)
        gpsCheckSummary();
    diagSend(modeId, "%s check ended: %s", modeName(mode), why);
    diagSend(modeId, "done");
    mode = MODE_NONE;
    nfcOnLeave = nullptr;
    setLedMode(LEDS_NORMAL);
}

// NFC check: a card was lifted away
static void nfcCheckLeave(const char *uid, unsigned long dwellMs, uint32_t seen, uint32_t checks)
{
    diagSend(modeId, "LEAVE %s present %lu ms, seen in %u of %u checks (%u%%)", uid, dwellMs, (unsigned)seen,
             (unsigned)checks, checks ? (unsigned)(100 * seen / checks) : 0);
}

void checkTap(const NfcTap &tap)
{
    if (mode == MODE_NFC)
    { // the NFC check is the bench tool for phones too: kind, SAK, and how long the phone took
        if (tap.kind == TAP_PHONE)
            diagSend(modeId, "ARRIVE phone %s read in %u ms, answered in %u ms (SAK %02X)", tap.id.c_str(),
                     (unsigned)tap.readMs, (unsigned)tap.phoneMs, tap.sak);
        else if (tap.kind == TAP_PHONE_NOT_LINKED)
            diagSend(modeId, "ARRIVE phone with MovIO, NOT LINKED (UID %s) answered in %u ms (SAK %02X)",
                     tap.id.c_str(), (unsigned)tap.phoneMs, tap.sak);
        else if (tap.phoneMs)
            diagSend(modeId, "ARRIVE %s read in %u ms (SAK %02X: accepts commands, no MovIO answer in %u ms)",
                     tap.id.c_str(), (unsigned)tap.readMs, tap.sak, (unsigned)tap.phoneMs);
        else
            diagSend(modeId, "ARRIVE %s read in %u ms (SAK %02X)", tap.id.c_str(), (unsigned)tap.readMs, tap.sak);
        play(SND_BLIP);
    }
    else
    { // GPS check: the tap is read but not sent (it's a check, not service)
        diagSend(modeId, "card %s not sent (GPS check running)", tap.id.c_str());
        play(SND_PROBLEM);
    }
}

// ---------- commands ----------
static bool isId(const char *s)
{
    size_t n = strlen(s);
    if (n == 0 || n > 9) // the backend's ids and the laptop console's 9xxxxxxxx both fit
        return false;
    for (size_t i = 0; i < n; i++)
        if (!isdigit((unsigned char)s[i]))
            return false;
    return true;
}

void handleCommand(const char *text)
{
    Serial.printf("[CMD] %s\n", text);
    char buf[120];
    strncpy(buf, text, sizeof(buf) - 1);
    buf[sizeof(buf) - 1] = 0;
    char *id = strtok(buf, " \t");
    char *cmd = strtok(nullptr, " \t");
    char *arg1 = strtok(nullptr, " \t");
    char *arg2 = strtok(nullptr, " \t");
    if (!id || !isId(id))
    {
        diagSend("-", "err bad command line: %s", text);
        return;
    }
    if (!cmd)
    {
        diagSend(id, "err unknown");
        return;
    }
    int minutes = arg1 ? constrain(atoi(arg1), 1, 30) : 10;

    bool isCheck = !strcmp(cmd, "gps") || !strcmp(cmd, "nfc") || !strcmp(cmd, "test") || !strcmp(cmd, "retune") ||
                   !strcmp(cmd, "enrol");
    if (isCheck && tripActive)
    {
        diagSend(id, "err trip running");
        return;
    }
    if (isCheck && mode != MODE_NONE)
    {
        diagSend(id, "err busy %s", modeName(mode));
        return;
    }

    if (!strcmp(cmd, "status"))
    {
        diagSend(id, "ok");
        sendStatusLine(id);
        diagSend(id, "done");
    }
    else if (!strcmp(cmd, "gps"))
    {
        diagSend(id, "ok");
        gpsMaxInView = 0;
        gpsHadFix = false;
        gpsFirstFixDone = false;
        gpsReportsAtLine = gpsReports;
        gpsBadAtLine = gps.failedChecksum();
        gpsCheckFrom = millis();
        gpsCheckFixAt = 0;
        gpsFixAtStart = fixOk;
        gpsMaxUsed = 0;
        gpsBestHdop = 99.9;
        gpsRestartsFrom = gpsRestarts;
        gpsLossesFrom = gpsDataLosses;
        startCheck(id, MODE_GPS, minutes);
        setLedMode(LEDS_GPS);
        diagSend(id, "GPS check for %d min: white blinks = most satellites seen, green = fix, beeps = fix found / holding; "
                     "red blink = no GPS data; LOW beeps = power problem (1 long = GPS restarted, 3 short = GPS data lost)",
                 minutes);
        // As 05f: say why the ESP32 itself last started. A brownout means the supply dipped.
        diagSend(id, "ESP32 last started because of: %s (brownouts so far %u)%s", resetShort, (unsigned)brownoutCount,
                 strcmp(resetShort, "brownout") == 0 ? " - POWER DIP, check the power bank and cable" : "");
    }
    else if (!strcmp(cmd, "nfc"))
    {
        diagSend(id, "ok");
        startCheck(id, MODE_NFC, minutes);
        nfcOnLeave = nfcCheckLeave;
        setLedMode(LEDS_NFC);
        diagSend(id, "NFC check for %d min: green stays on while a card is in range, red + long beep = PN532 restarted (I2C "
                     "wires or 3.3 V); cards are not sent", minutes);
    }
    else if (!strcmp(cmd, "test"))
    {
        diagSend(id, "ok");
        startCheck(id, MODE_TEST, 1);
        setLedMode(LEDS_TEST);
        testStep = 0;
        testNextAt = millis();
    }
    else if (!strcmp(cmd, "retune"))
    {
        diagSend(id, "ok");
        tuneNfc(id); // about a second; card reading pauses meanwhile
        diagSend(id, "done");
    }
    else if (!strcmp(cmd, "enrol"))
    {
        if (!inService())
        { // the backend ignores records from a unit that is not registered
            diagSend(id, "err out of service");
            return;
        }
        diagSend(id, "ok");
        startCheck(id, MODE_ENROL, minutes);
        setLedMode(LEDS_ENROL);
        diagSend(id, "reading cards for %d min: each card is sent for linking, never charged", minutes);
    }
    else if (!strcmp(cmd, "set") && arg1 && !strcmp(arg1, "loc") && arg2)
    {
        int s = atoi(arg2);
        if (s < 5 || s > 300)
        {
            diagSend(id, "err loc must be 5-300 s");
            return;
        }
        diagSend(id, "ok");
        setLocationSeconds(s);
        diagSend(id, "location every %d s (until the next config from the backend)", s);
        diagSend(id, "done");
    }
    else if (!strcmp(cmd, "stop"))
    {
        diagSend(id, "ok");
        if (mode == MODE_NONE)
            diagSend(id, "no check running");
        endCheck("stopped");
        diagSend(id, "done");
    }
    else if (!strcmp(cmd, "restart"))
    {
        diagSend(id, "ok"); // a restart has no "done": its ok ends it
        restartPending = true;
        restartAskedAt = millis();
    }
    else
    {
        diagSend(id, "err unknown");
    }
}

// ---------- the running check, step by step (called every loop) ----------
static void gpsCheckStep(unsigned long now)
{
    gpsNoData = gpsDataLost;
    int view = satsInView.isValid() ? atoi(satsInView.value()) : 0;
    if (view > gpsMaxInView)
        gpsMaxInView = view;
    gpsFixNow = fixOk;
    if (fixOk)
    {
        gpsHadFix = true;
        int used = gps.satellites.isValid() ? (int)gps.satellites.value() : 0;
        if (used > gpsMaxUsed)
            gpsMaxUsed = used;
        if (gps.hdop.isValid() && gps.hdop.hdop() < gpsBestHdop)
            gpsBestHdop = gps.hdop.hdop();
        gpsFixLat = gps.location.lat();
        gpsFixLng = gps.location.lng();
        if (!gpsFirstFixDone)
        {
            gpsFirstFixDone = true;
            play(SND_FIX1);
            gpsNextBeepAt = now + 30000;
            if (gpsFixAtStart)
                diagSend(modeId, "FIX (the GPS already had one; first fix since start-up came %lu s after power-on)",
                         firstFixAt / 1000);
            else
            {
                gpsCheckFixAt = now;
                diagSend(modeId, "FIX %lu s into the check (%lu s after power-on)", (now - gpsCheckFrom) / 1000, now / 1000);
            }
        }
        else if ((long)(now - gpsNextBeepAt) >= 0)
        {
            play(SND_FIXHOLD);
            gpsNextBeepAt = now + 30000;
        }
    }
    if ((long)(now - nextLineAt) >= 0)
    {
        nextLineAt = now + 10000;
        // The result first (satellites, fix), then the GPS's data health: the likely reason when there
        // is no fix. About 10 reports per 10 s with 0 bad = the module and its wires are fine, so a
        // missing fix is the sky or the antenna. Restarts / losses are counted since start-up (04w).
        unsigned long reports = gpsReports - gpsReportsAtLine, bad = gps.failedChecksum() - gpsBadAtLine;
        gpsReportsAtLine = gpsReports;
        gpsBadAtLine = gps.failedChecksum();
        char data[96];
        if (gpsNoData)
            snprintf(data, sizeof(data), "NO DATA from the GPS module (wires? power?)");
        else
            snprintf(data, sizeof(data), "data %lu reports, %lu bad in 10 s", reports, bad);
        char faults[64] = "";
        if (gpsRestarts || gpsDataLosses)
            snprintf(faults, sizeof(faults), "; since start-up %lu GPS restarts, %lu data losses", gpsRestarts, gpsDataLosses);
        if (fixOk)
            diagSend(modeId, "in view %d, used %u, hdop %.1f, fix yes %.6f,%.6f | %s%s", view, (unsigned)gps.satellites.value(),
                     gps.hdop.hdop(), gps.location.lat(), gps.location.lng(), data, faults);
        else
            diagSend(modeId, "in view %d, used %u, fix no | %s%s", view,
                     gps.satellites.isValid() ? (unsigned)gps.satellites.value() : 0, data, faults);
    }
}

// One light or sound per second, each announced on the console.
static void testStepRun(unsigned long now)
{
    if ((long)(now - testNextAt) < 0)
        return;
    testNextAt = now + 1000;
    digitalWrite(LED_GREEN, LOW);
    digitalWrite(LED_RED, LOW);
    digitalWrite(LED_STATUS, LOW);
    switch (testStep++)
    {
    case 0:
        digitalWrite(LED_GREEN, HIGH);
        diagSend(modeId, "green LED on");
        break;
    case 1:
        digitalWrite(LED_RED, HIGH);
        diagSend(modeId, "red LED on");
        break;
    case 2:
        digitalWrite(LED_STATUS, HIGH);
        diagSend(modeId, "white LED on");
        break;
    case 3:
        play(SND_QUEUED);
        diagSend(modeId, "sound: card queued (fast double beep)");
        break;
    case 4:
        play(SND_PROBLEM);
        diagSend(modeId, "sound: problem (long beep)");
        break;
    case 5:
        play(SND_START);
        diagSend(modeId, "sound: trip started (1 beep)");
        break;
    case 6:
        play(SND_END);
        diagSend(modeId, "sound: trip ended (3 beeps)");
        break;
    case 7:
        play(SND_ALARM);
        diagSend(modeId, "sound: power alarm (one long LOW beep)");
        break;
    default:
        endCheck("finished");
    }
}

void maintenanceLoop()
{
    unsigned long now = millis();

    if (justConnected)
    {
        justConnected = false;
        nextHealthAt = now;
    }
    if (netUp && (long)(now - nextHealthAt) >= 0)
    {
        nextHealthAt = now + 60000;
        sendHealth();
    }

    if (mode != MODE_NONE && mode != MODE_TEST && (long)(now - modeEndsAt) >= 0)
        endCheck("time is up");
    if (mode == MODE_ENROL && !inService())
        endCheck("unit out of service");
    if (mode == MODE_GPS)
        gpsCheckStep(now);
    if (mode == MODE_NFC && (long)(now - nextLineAt) >= 0)
    {
        nextLineAt = now + 10000;
        diagSend(modeId, "last 10 s: %u checks, %u reads; PN532 restarts since start-up %u", (unsigned)nfcChecksLast10s(),
                 (unsigned)nfcReadsLast10s(), (unsigned)nfcRestarts());
    }
    if (mode == MODE_TEST)
        testStepRun(now);

    // Restart once the "ok" and any waiting records are out (at least 3 s), or after 30 s anyway.
    if (restartPending)
    {
        bool sent = uxQueueMessagesWaiting(ctlQ) == 0 && uxQueueMessagesWaiting(outQ) == 0;
        if ((sent && now - restartAskedAt >= 3000) || now - restartAskedAt >= 30000)
        {
            Serial.println("[CMD] restarting now");
            Serial.flush();
            ESP.restart();
        }
    }
}

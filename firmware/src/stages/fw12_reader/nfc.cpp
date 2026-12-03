#include "nfc.h"
#include "watch.h"
#include "shared.h"
#include "maintenance.h"
#include <Wire.h>
#include <PN532_I2C.h>
#include <PN532.h>
#include <stdarg.h>

static PN532_I2C pn532i2c(Wire);
static PN532 nfc(pn532i2c);

static String uidToHex(const uint8_t *uid, uint8_t len)
{
    String s;
    for (uint8_t i = 0; i < len; i++)
    {
        if (uid[i] < 0x10)
            s += "0";
        s += String(uid[i], HEX);
    }
    s.toUpperCase();
    return s;
}

// Free a stuck I2C bus: clock SCL until the PN532 lets go of SDA, then send a STOP.
static void recoverI2C()
{
    Wire.end();
    pinMode(SDA_PIN, INPUT_PULLUP);
    pinMode(SCL_PIN, OUTPUT_OPEN_DRAIN);
    for (int i = 0; i < 9 && digitalRead(SDA_PIN) == LOW; i++)
    {
        digitalWrite(SCL_PIN, LOW);
        delayMicroseconds(10);
        digitalWrite(SCL_PIN, HIGH);
        delayMicroseconds(10);
    }
    pinMode(SDA_PIN, OUTPUT_OPEN_DRAIN);
    digitalWrite(SDA_PIN, LOW);
    delayMicroseconds(10);
    digitalWrite(SCL_PIN, HIGH);
    delayMicroseconds(10);
    digitalWrite(SDA_PIN, HIGH);
    delayMicroseconds(10);
    Wire.begin(SDA_PIN, SCL_PIN);
    Wire.setClock(100000);
    Wire.setTimeOut(25);
}

// ---------- NFC speed self-tuning (runs at start-up, cards away) ----------
// Each card check costs a fixed amount of time, set by four PN532 / I2C settings. Measured on
// this box: ~1,030 ms per check with the old fixed settings (1 check per second = slow taps).
// We try a few combinations with no card present, keep the fastest one that still works, and
// print the table so the result can be recorded.
static int nfcRetries = 2, nfcReadTimeoutMs = 100, nfcWireTimeoutMs = 25, nfcI2cKHz = 100;

static void applyNfcSettings(int r, int t, int w, int k)
{
    nfcRetries = r;
    nfcReadTimeoutMs = t;
    nfcWireTimeoutMs = w;
    nfcI2cKHz = k;
    Wire.setTimeOut(w);
    Wire.setClock(k * 1000UL);
    Wire.setTimeOut(w); // timeout set before AND after the clock
    nfc.setPassiveActivationRetries((uint8_t)r);
}

static uint32_t timeEmptyChecks()
{ // average of up to 3 checks; stop early if clearly slow
    uint32_t sum = 0;
    int n = 0;
    uint8_t u[10], l; // room for the longest UID (10 bytes)
    for (; n < 3; n++)
    {
        unsigned long t0 = millis();
        nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, u, &l, nfcReadTimeoutMs);
        uint32_t ms = millis() - t0;
        sum += ms;
        if (ms > 500)
        {
            n++;
            break;
        }
    }
    return sum / n;
}

// Print a tuning line, and send it to the console too when a remote retune asked for it.
static void say(const char *diagId, const char *fmt, ...)
{
    char line[200];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(line, sizeof(line), fmt, ap);
    va_end(ap);
    Serial.printf("[NFC] %s\n", line);
    if (diagId)
        diagSend(diagId, "%s", line);
}

void tuneNfc(const char *diagId)
{
    struct Cfg
    {
        int r, t, w, k;
    };
    const Cfg cfgs[] = {{2, 100, 25, 100}, {2, 20, 25, 100}, {2, 100, 5, 100}, {1, 30, 10, 100}, {2, 100, 25, 400}};
    say(diagId, "tuning check speed (keep cards away)...");
    int best = -1;
    uint32_t bestMs = 999999;
    for (int i = 0; i < (int)(sizeof(cfgs) / sizeof(cfgs[0])); i++)
    {
        applyNfcSettings(cfgs[i].r, cfgs[i].t, cfgs[i].w, cfgs[i].k);
        delay(20);
        uint32_t ms = timeEmptyChecks();
        bool alive = nfc.getFirmwareVersion() != 0;
        say(diagId, "  r%d t%d w%d k%d -> %u ms per check%s", cfgs[i].r, cfgs[i].t, cfgs[i].w, cfgs[i].k,
                      (unsigned)ms, alive ? "" : "  (PN532 stopped answering - rejected)");
        if (alive && ms < bestMs)
        {
            bestMs = ms;
            best = i;
        }
        if (!alive)
        {
            recoverI2C();
            delay(50);
            nfc.SAMConfig();
        }
    }
    if (best < 0)
        best = 0;
    int chosenR = cfgs[best].r < 2 ? 2 : cfgs[best].r; // r0/r1 detect a present card only ~2% of polls
    applyNfcSettings(chosenR, cfgs[best].t, cfgs[best].w, cfgs[best].k);
    nfc.SAMConfig();
    // Where does the time go? Time the parts of ONE empty check separately.
    {
        uint8_t cmd[3] = {0x4A, 1, 0x00}; // InListPassiveTarget: 1 card, ISO14443A
        uint8_t buf[64];
        unsigned long t0 = millis();
        int8_t w = pn532i2c.writeCommand(cmd, 3); // send command + wait for the PN532's ACK
        unsigned long tCmd = millis() - t0;
        t0 = millis();
        int16_t r = pn532i2c.readResponse(buf, sizeof(buf), nfcReadTimeoutMs); // wait for the answer
        unsigned long tResp = millis() - t0;
        t0 = millis();
        uint8_t got = Wire.requestFrom((uint8_t)0x24, (uint8_t)7); // one plain I2C read
        while (Wire.available())
            Wire.read();
        unsigned long tRead = millis() - t0;
        t0 = millis();
        bool fw = nfc.getFirmwareVersion() != 0;
        unsigned long tFw = millis() - t0;
        say(diagId, "step timing: command+ACK %lu ms (rc %d) | answer %lu ms (rc %d) | one I2C read %lu ms (%u bytes) | firmware query %lu ms (%s)",
                      tCmd, w, tResp, r, tRead, got, tFw, fw ? "ok" : "fail");
    }
    say(diagId, "chosen r%d t%d w%d k%d: %u ms per check (about %.0f checks per second)",
                  nfcRetries, nfcReadTimeoutMs, nfcWireTimeoutMs, nfcI2cKHz, (unsigned)bestMs, bestMs ? 1000.0f / bestMs : 0.0f);
}

static uint32_t restarts = 0;

static void startPn532()
{
    int attempt = 0;
    while (true)
    {
        attempt++;
        recoverI2C();
        delay(50);
        if (nfc.getFirmwareVersion())
        {
            nfc.SAMConfig();
            applyNfcSettings(nfcRetries, nfcReadTimeoutMs, nfcWireTimeoutMs, nfcI2cKHz); // keep tuned settings after a recovery
            Serial.printf("PN532 ready (attempt %d)\n", attempt);
            watchNfc(false, "PN532 answering again (attempt %d)", attempt);
            return;
        }
        Serial.printf("PN532 not answering (attempt %d) - retrying\n", attempt);
        if (attempt % 10 == 0) // every ~5 s while it stays silent (the console line goes out on core 0)
            watchNfc(true, "PN532 still not answering (attempt %d) - its I2C wires (G21/G22) or 3.3 V", attempt);
        digitalWrite(LED_RED, HIGH);
        delay(250);
        digitalWrite(LED_RED, LOW);
        delay(250);
    }
}

void nfcBegin()
{
    startPn532();
    tuneNfc();
}

// ---------- phones (Android HCE) ----------
// A phone acting as a card shows a new random UID on every tap, so the UID says nothing about who
// it is. For an item that accepts commands (SAK bit 0x20) we send ONE command, a SELECT of MovIO's
// application ID, and the MovIO app answers with the phone's token. Bytes:
//   00 A4 04 00   SELECT by name          06 = name length
//   F0 4D 4F 56 49 4F   MovIO's AID: F0 (private range) + "MOVIO"      00 = any answer length
// Must match MovioHceService.AID and apduservice.xml in the app.
static uint8_t SELECT_MOVIO[] = {0x00, 0xA4, 0x04, 0x00, 0x06, 0xF0, 0x4D, 0x4F, 0x56, 0x49, 0x4F, 0x00};
static const uint8_t SAK_ACCEPTS_COMMANDS = 0x20;
// How long to wait for the phone. A phone usually answers in tens of ms; the first tap after the
// app was closed can take longer while Android starts MovIO's service. Longer would hold up card
// checks; shorter would miss slow phones (they then count as an unknown card). Measure on the bench.
static const uint16_t PHONE_ANSWER_TIMEOUT_MS = 400;
static const size_t TOKEN_LEN = 33; // "P" + 32 hex

enum PhoneAnswer
{
    PHONE_TOKEN,      // a linked MovIO phone: token + 90 00
    PHONE_NOT_LINKED, // MovIO app, phone not linked: 69 85
    PHONE_NONE,       // no answer, Android's own 6A 82 (no MovIO app), or anything else
};

static bool isTokenChar(uint8_t c) { return (c >= '0' && c <= '9') || (c >= 'A' && c <= 'F'); }

static PhoneAnswer askPhone(String &token)
{
    // InDataExchange's answer: the PN532's status byte is removed by the library, then the
    // phone's bytes. Room for the token, 90 00, and a little more.
    uint8_t answer[48];
    uint8_t len = sizeof(answer);
    if (!nfc.inDataExchange(SELECT_MOVIO, sizeof(SELECT_MOVIO), answer, &len, PHONE_ANSWER_TIMEOUT_MS))
        return PHONE_NONE;
    if (len == 2 && answer[0] == 0x69 && answer[1] == 0x85)
        return PHONE_NOT_LINKED;
    if (len != TOKEN_LEN + 2 || answer[TOKEN_LEN] != 0x90 || answer[TOKEN_LEN + 1] != 0x00 || answer[0] != 'P')
        return PHONE_NONE;
    for (size_t i = 1; i < TOKEN_LEN; i++)
        if (!isTokenChar(answer[i]))
            return PHONE_NONE;
    token = "";
    for (size_t i = 0; i < TOKEN_LEN; i++)
        token += (char)answer[i];
    return PHONE_TOKEN;
}

// ---------- card presence ----------
// A card resting on the lid is seen on EVERY poll. One physical tap = one event: an item counts as
// a new tap when it ARRIVES, and stays "present" until it has been missed for at least ABSENT_POLLS
// polls AND ABSENT_MS milliseconds (both, so it works whether polling is fast or slow). Several
// items at once are tracked separately (each gets its own beep).
// An item is known by its id (card UID or phone token). A phone may show a different random UID
// on later checks while it rests on the lid, so the last UID it showed is kept too: a check that
// sees that UID again needs no new SELECT, and a new UID that answers with the same token is
// still the same phone, not a new tap.
static const int MAX_PRESENT = 4, ABSENT_POLLS = 3;
static const unsigned long ABSENT_MS = 400; // a card must be gone this long to count as lifted
static const size_t ID_SIZE = 34;           // a phone token (33) or a UID (up to 20 hex) + end mark
struct Present
{
    char uid[ID_SIZE];    // the id: card UID or phone token
    char rawUid[21];      // the UID it showed on its last check (the same as uid for a card)
    int missed;
    unsigned long lastSeen;
    unsigned long arrivedAt; // for the NFC check: how long it stayed
    uint32_t checks, seen;   // checks made while it was there, and how many saw it
};
static Present present[MAX_PRESENT];
static int presentCount = 0;
static int misses = 0;                                 // polls without a card, for the PN532 health check
static int slowChecks = 0;                             // consecutive stalled checks (PN532 stuck)
static uint32_t checksInWindow = 0, readsInWindow = 0; // counted every 10 s and printed
static uint32_t lastChecks = 0, lastReads = 0;         // the last full window, for health
static unsigned long windowFrom = 0;

void (*nfcOnLeave)(const char *, unsigned long, uint32_t, uint32_t) = nullptr;

uint32_t nfcChecksLast10s() { return lastChecks; }
uint32_t nfcReadsLast10s() { return lastReads; }
uint32_t nfcRestarts() { return restarts; }
int nfcCardsPresent() { return presentCount; }

bool nfcPoll(NfcTap &tap)
{
    uint8_t raw[10];
    uint8_t len = 0;
    unsigned long pollStart = millis();
    bool gotCard = nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, raw, &len, nfcReadTimeoutMs);
    uint32_t pollMs = millis() - pollStart; // the check only: a phone's answer time is kept apart
    String rawUid = gotCard ? uidToHex(raw, len) : "";
    uint8_t sak = gotCard ? nfc.lastSak() : 0;

    // Self-healing: a normal check takes ~20 ms. If the PN532 or its I2C bus gets stuck, every
    // check stalls for seconds and taps are lost. Two slow checks in a row -> restart the PN532
    // at once (bus recovery + re-initialise, ~1 s) instead of waiting for the slow health check.
    if (pollMs > 300)
    {
        if (++slowChecks >= 2)
        {
            Serial.printf("[NFC] checks stalled (%u ms) - restarting the PN532\n", (unsigned)pollMs);
            restarts++;
            watchNfc(true, "PN532 RESTARTED (#%u): card checks stalled (%u ms)", (unsigned)restarts, (unsigned)pollMs);
            startPn532();
            slowChecks = 0;
            misses = 0;
            return false;
        }
    }
    else
    {
        slowChecks = 0;
    }
    checksInWindow++;
    if (gotCard)
        readsInWindow++;
    if (millis() - windowFrom >= 10000)
    { // proof that card checking never stops (e.g. during [NET] work)
        Serial.printf("[NFC] last 10 s: %u checks, %u reads\n", (unsigned)checksInWindow, (unsigned)readsInWindow);
        lastChecks = checksInWindow;
        lastReads = readsInWindow;
        checksInWindow = 0;
        readsInWindow = 0;
        windowFrom = millis();
    }

    // ---- presence: is this a NEW arrival? ----
    bool newTap = false;
    String id = rawUid;
    TapKind kind = TAP_CARD;
    uint32_t phoneMs = 0;
    for (int i = 0; i < presentCount; i++)
        present[i].checks++;
    if (gotCard)
    {
        misses = 0;
        int found = -1;
        for (int i = 0; i < presentCount; i++)
            if (rawUid == present[i].rawUid)
                found = i; // the same item as on its last check: no need to ask again

        if (found < 0 && (sak & SAK_ACCEPTS_COMMANDS))
        { // an item that accepts commands and wasn't here a moment ago: is it a MovIO phone?
            unsigned long askStart = millis();
            String token;
            PhoneAnswer answer = askPhone(token);
            phoneMs = millis() - askStart;
            if (answer == PHONE_TOKEN)
            {
                id = token;
                kind = TAP_PHONE;
            }
            else if (answer == PHONE_NOT_LINKED)
                kind = TAP_PHONE_NOT_LINKED;
            for (int i = 0; i < presentCount; i++)
                if (id == present[i].uid)
                    found = i; // a phone still resting here, showing a new UID
        }

        if (found >= 0)
        { // still present
            present[found].missed = -1;
            present[found].lastSeen = millis();
            present[found].seen++;
            strncpy(present[found].rawUid, rawUid.c_str(), sizeof(present[found].rawUid) - 1);
            present[found].rawUid[sizeof(present[found].rawUid) - 1] = 0;
        }
        else
        {
            newTap = true;
            if (presentCount < MAX_PRESENT)
            {
                Present &p = present[presentCount];
                strncpy(p.uid, id.c_str(), sizeof(p.uid) - 1);
                p.uid[sizeof(p.uid) - 1] = 0;
                strncpy(p.rawUid, rawUid.c_str(), sizeof(p.rawUid) - 1);
                p.rawUid[sizeof(p.rawUid) - 1] = 0;
                p.missed = -1;
                p.lastSeen = millis();
                p.arrivedAt = millis();
                p.checks = 1;
                p.seen = 1;
                presentCount++;
            }
        }
    }
    else if (++misses >= 200)
    { // ~200 empty polls: is the PN532 alive?
        misses = 0;
        if (!nfc.getFirmwareVersion())
        {
            Serial.println("PN532 stopped answering - recovering");
            restarts++;
            watchNfc(true, "PN532 RESTARTED (#%u): it stopped answering", (unsigned)restarts);
            startPn532();
        }
    }
    for (int i = presentCount - 1; i >= 0; i--)
    { // forget items that have been lifted away
        if (++present[i].missed >= ABSENT_POLLS && millis() - present[i].lastSeen >= ABSENT_MS)
        {
            if (nfcOnLeave)
            { // the misses at the end were after it left, so they don't count against it
                uint32_t checks = present[i].checks > (uint32_t)present[i].missed ? present[i].checks - present[i].missed : present[i].seen;
                nfcOnLeave(present[i].uid, present[i].lastSeen - present[i].arrivedAt, present[i].seen, checks);
            }
            presentCount--;
            present[i] = present[presentCount];
        }
    }

    if (newTap)
    {
        tap.id = id;
        tap.kind = kind;
        tap.readMs = pollMs;
        tap.phoneMs = phoneMs;
        tap.sak = sak;
    }
    return newTap;
}

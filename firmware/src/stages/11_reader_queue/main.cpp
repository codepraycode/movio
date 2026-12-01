// TapTrace 11 - Reader QUEUE: a deliberately NAIVE reader. "Let the tap tap, let the trace trace."
// The reader only DETECTS and SENDS. Every verdict (credits, trip running, duplicates, refusals)
// belongs to the backend.
//   loop()     (core 1): card reader, button, GPS, lights, buzzer -> records into the send queue
//   modemTask  (core 0): SIM7070G on, register, data, MQTT, publish queued records one by one
// Tap feedback - the only question the reader answers is "is this card in the send queue?":
//   GREEN + fast double beep = yes (just added, or already waiting there)
//   RED   + long beep        = no, it could not be added (something is wrong, e.g. queue full)
// A card is not added twice while its earlier tap is still waiting to be sent.
// White LED (driver): off = no trip; fast flash = no GPS fix; steady with a short blink-off =
// a LOCATION with a fix was SENT. Trip button: 1 beep = trip started, 3 beeps = trip ended.
#include <Arduino.h>
#include <Wire.h>
#include <PN532_I2C.h>
#include <PN532.h>
#include <TinyGPSPlus.h>
#include <Ticker.h>
#include <Preferences.h>
#include <esp_system.h>
#include "secrets.h" // MQTT_HOST, MQTT_PORT, MQTT_USER (flespi token), MQTT_PASS, DEVICE_ID, APN - gitignored

// ---------- settings ----------
// Topics: movio/taptrace/<DEVICE_ID>/events (one CSV line per record) and .../status (hardware
// report on each connect). DEVICE_ID is the unit's registered code, e.g. "taptrace-01"; the
// flespi token only allows this unit's own topics. The backend bridge reads both (CLAUDE.md §9).
const char *FW_VERSION = "11.1";
const String TOPIC_EVENTS = String("movio/taptrace/") + DEVICE_ID + "/events";
const String TOPIC_STATUS = String("movio/taptrace/") + DEVICE_ID + "/status";

// ---------- pins ----------
const int SDA_PIN = 21, SCL_PIN = 22;
const int LED_GREEN = 26, LED_RED = 27, LED_STATUS = 14, BUZZER = 4, BUTTON = 13;
const int MODEM_RX = 32, MODEM_TX = 33, PWRKEY = 25;
const int BUZZ_FREQ = 2700;
const unsigned long LOCATION_EVERY_MS = 5000;
const unsigned long HEARTBEAT_MS = 200;

PN532_I2C pn532i2c(Wire);
PN532 nfc(pn532i2c);
TinyGPSPlus gps;
HardwareSerial GPS(2);
HardwareSerial MODEM(1);
Ticker ledTicker, tapLedOff;

struct Msg
{
    char line[112];
    bool locFix;
    char uid[16];
};
QueueHandle_t outQ;

volatile bool tripActive = false, fixOk = false, netUp = false;
volatile bool whiteBlinking = false;
volatile unsigned long whiteBackOnAt = 0;
volatile unsigned long sentCount = 0, droppedCount = 0;
bool lastBtn = HIGH;
unsigned long nextLocAt = 0;
int misses = 0; // polls without a card, for the PN532 health check

// Card presence: a card resting on the lid is seen on EVERY poll. One physical tap = one event:
// a UID counts as a new tap when it ARRIVES, and stays "present" until it has been missed for
// at least ABSENT_POLLS polls AND ABSENT_MS milliseconds (both, so it works whether polling is
// fast or slow). Several cards at once are tracked separately (each gets its own beep).
const int MAX_PRESENT = 4, ABSENT_POLLS = 3;
const unsigned long ABSENT_MS = 400; // a card must be gone this long to count as lifted
struct Present
{
    char uid[16];
    int missed;
    unsigned long lastSeen;
};
Present present[MAX_PRESENT];
int presentCount = 0;
uint32_t checksInWindow = 0, readsInWindow = 0; // counted every 10 s and printed
int slowChecks = 0;                             // consecutive stalled checks (PN532 stuck)
unsigned long windowFrom = 0;

// Taps waiting in the send queue. Used only to answer "is this card already queued?".
// Both cores touch it (reader adds, modem task removes after sending), so it is guarded.
const int MAX_PENDING = 40;
char pendingUid[MAX_PENDING][16];
int pendingCount = 0;
portMUX_TYPE pendingMux = portMUX_INITIALIZER_UNLOCKED;

int pendingIndex(const char *uid)
{ // call only while holding pendingMux
    for (int i = 0; i < pendingCount; i++)
        if (strcmp(pendingUid[i], uid) == 0)
            return i;
    return -1;
}
void pendingRemove(const char *uid)
{ // modem task: a tap was really sent
    portENTER_CRITICAL(&pendingMux);
    int i = pendingIndex(uid);
    if (i >= 0)
    {
        pendingCount--;
        if (i != pendingCount)
            strcpy(pendingUid[i], pendingUid[pendingCount]);
    }
    portEXIT_CRITICAL(&pendingMux);
}

// =====================================================================
//                          READER SIDE (core 1)
// =====================================================================
// ---------- buzzer: sound patterns played by a timer, so the card reader never waits ----------
// The MH-FMD module sounds when its input is driven at 2.7 kHz and is silent when held HIGH.
// We use the ESP32's PWM (LEDC): 50 % duty = tone, 100 % duty (steady HIGH) = silent.
// A pattern is a list of durations in ms: on, off, on, off, ...  A 5 ms timer steps through it.
const int BUZZ_CH = 2;                                // LEDC channel for the buzzer
const uint16_t SND_QUEUED[] = {70, 50, 70};           // fast double beep: card is in the queue
const uint16_t SND_PROBLEM[] = {700};                 // long beep: could not queue it
const uint16_t SND_START[] = {120};                   // trip started / reader ready
const uint16_t SND_END[] = {120, 100, 120, 100, 120}; // trip ended
Ticker soundTicker;
const uint16_t *volatile soundPat = nullptr;
volatile int soundLen = 0, soundIdx = 0;
volatile unsigned long soundNextAt = 0;

void buzzerOn(bool on) { ledcWrite(BUZZ_CH, on ? 128 : 255); } // 255 = full duty = steady HIGH
void soundTick()
{ // runs every 5 ms on the timer
    if (soundLen == 0 || (long)(millis() - soundNextAt) < 0)
        return;
    int next = soundIdx + 1;
    if (next >= soundLen)
    {
        buzzerOn(false);
        soundLen = 0;
        return;
    }
    soundIdx = next;
    buzzerOn(next % 2 == 0); // even positions are "on", odd are "off"
    soundNextAt = millis() + soundPat[next];
}
void playSound(const uint16_t *pat, int len)
{                 // starts a pattern and returns at once
    soundLen = 0; // stop whatever was playing
    soundPat = pat;
    soundIdx = 0;
    soundNextAt = millis() + pat[0];
    buzzerOn(true);
    soundLen = len;
}
#define PLAY(snd) playSound(snd, sizeof(snd) / sizeof(snd[0]))
void feedGps()
{
    while (GPS.available())
        gps.encode(GPS.read());
}

String uidToHex(const uint8_t *uid, uint8_t len)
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

void recoverI2C()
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
// ---------- NFC speed self-tuning (runs once at start-up, cards away) ----------
// Each card check costs a fixed amount of time, set by four PN532 / I2C settings. Measured on
// this box: ~1,030 ms per check with the old fixed settings (1 check per second = slow taps).
// At start-up we try a few combinations with no card present, keep the fastest one that still
// works, and print the table so the result can be recorded.
int nfcRetries = 2, nfcReadTimeoutMs = 100, nfcWireTimeoutMs = 25, nfcI2cKHz = 100;

void applyNfcSettings(int r, int t, int w, int k)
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
uint32_t timeEmptyChecks()
{ // average of up to 3 checks; stop early if clearly slow
    uint32_t sum = 0;
    int n = 0;
    uint8_t u[7], l;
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
void tuneNfc()
{
    struct Cfg
    {
        int r, t, w, k;
    };
    const Cfg cfgs[] = {{2, 100, 25, 100}, {2, 20, 25, 100}, {2, 100, 5, 100}, {1, 30, 10, 100}, {2, 100, 25, 400}};
    Serial.println("[NFC] tuning check speed (keep cards away)...");
    int best = -1;
    uint32_t bestMs = 999999;
    for (int i = 0; i < (int)(sizeof(cfgs) / sizeof(cfgs[0])); i++)
    {
        applyNfcSettings(cfgs[i].r, cfgs[i].t, cfgs[i].w, cfgs[i].k);
        delay(20);
        uint32_t ms = timeEmptyChecks();
        bool alive = nfc.getFirmwareVersion() != 0;
        Serial.printf("[NFC]   r%d t%d w%d k%d -> %u ms per check%s\n", cfgs[i].r, cfgs[i].t, cfgs[i].w, cfgs[i].k,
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
        Serial.printf("[NFC] step timing: command+ACK %lu ms (rc %d) | answer %lu ms (rc %d) | one I2C read %lu ms (%u bytes) | firmware query %lu ms (%s)\n",
                      tCmd, w, tResp, r, tRead, got, tFw, fw ? "ok" : "fail");
    }
    Serial.printf("[NFC] chosen r%d t%d w%d k%d: %u ms per check (about %.0f checks per second)\n",
                  nfcRetries, nfcReadTimeoutMs, nfcWireTimeoutMs, nfcI2cKHz, (unsigned)bestMs, bestMs ? 1000.0f / bestMs : 0.0f);
}

void startPn532()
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
            return;
        }
        Serial.printf("PN532 not answering (attempt %d) - retrying\n", attempt);
        digitalWrite(LED_RED, HIGH);
        delay(250);
        digitalWrite(LED_RED, LOW);
        delay(250);
    }
}

// One record per event: EVENT,uid,trip,lat,lng,sats,uptime_ms  (trip = 1 if a trip is running)
void buildLine(Msg &m, const char *event, const String &uid)
{
    bool fix = gps.location.isValid() && gps.location.age() < 3000;
    if (fix)
        snprintf(m.line, sizeof(m.line), "%s,%s,%d,%.6f,%.6f,%u,%lu", event, uid.c_str(), tripActive ? 1 : 0,
                 gps.location.lat(), gps.location.lng(), (unsigned)gps.satellites.value(), millis());
    else
        snprintf(m.line, sizeof(m.line), "%s,%s,%d,NOFIX,NOFIX,0,%lu", event, uid.c_str(), tripActive ? 1 : 0, millis());
    m.locFix = fix && strcmp(event, "LOCATION") == 0;
    m.uid[0] = 0;
}

// Trip and location records (printed AND queued for sending)
void report(const char *event)
{
    Msg m;
    buildLine(m, event, "");
    Serial.println(m.line);
    if (xQueueSend(outQ, &m, 0) != pdTRUE)
    {
        droppedCount++;
        Serial.println("[NET] queue full - record dropped");
    }
}

// A tap: returns true if the card is now in the send queue (just added, or already waiting),
// false if it could not be added. No other checks - the backend decides what the tap means.
bool queueTap(const String &uid)
{
    portENTER_CRITICAL(&pendingMux);
    bool already = pendingIndex(uid.c_str()) >= 0;
    bool room = pendingCount < MAX_PENDING;
    if (!already && room)
    {
        strncpy(pendingUid[pendingCount], uid.c_str(), 15);
        pendingUid[pendingCount][15] = 0;
        pendingCount++;
    }
    portEXIT_CRITICAL(&pendingMux);
    if (already)
    {
        Serial.printf("TAP_QUEUED_ALREADY,%s\n", uid.c_str());
        return true;
    }
    if (!room)
        return false;

    Msg m;
    buildLine(m, "TAP", uid);
    strncpy(m.uid, uid.c_str(), 15);
    m.uid[15] = 0;
    Serial.println(m.line);
    if (xQueueSend(outQ, &m, 0) != pdTRUE)
    { // queue full: undo, report failure
        pendingRemove(uid.c_str());
        droppedCount++;
        return false;
    }
    return true;
}

void tapLedsOff()
{
    digitalWrite(LED_GREEN, LOW);
    digitalWrite(LED_RED, LOW);
}

// White LED every 20 ms (timer, independent of loop)
void updateWhite()
{
    if (whiteBlinking && (long)(millis() - whiteBackOnAt) >= 0)
        whiteBlinking = false;
    bool white;
    if (!tripActive)
        white = false;
    else if (!fixOk)
        white = (millis() / 250) % 2 == 0;
    else
        white = !whiteBlinking;
    digitalWrite(LED_STATUS, white ? HIGH : LOW);
}

// =====================================================================
//                          MODEM SIDE (core 0)
// =====================================================================
String mline;

void logNet(const char *s) { Serial.printf("[NET] %s\n", s); }

void handleUrc(const String &l)
{
    if (l.indexOf("+APP PDP: 0,DEACTIVE") >= 0)
        netUp = false;
    if (l.startsWith("+SMSTATE: 0"))
        netUp = false;
    if (l == "NORMAL POWER DOWN" || l == "RDY")
        netUp = false;
}

// Read modem lines until one contains `expect` (true), ERROR (false) or timeout (false).
bool waitFor(const char *expect, uint32_t ms, String *out = nullptr)
{
    uint32_t t0 = millis();
    while (millis() - t0 < ms)
    {
        while (MODEM.available())
        {
            char c = MODEM.read();
            if (c == '\r')
                continue;
            if (c == '\n')
            {
                if (mline.length())
                {
                    String l = mline;
                    mline = "";
                    handleUrc(l);
                    if (out)
                    {
                        *out += l;
                        *out += "\n";
                    }
                    if (expect && l.indexOf(expect) >= 0)
                        return true;
                    if (l == "ERROR" || l.startsWith("+CME ERROR"))
                        return false;
                }
            }
            else if (c >= 32 && c < 127)
            {
                mline += c;
                if (mline.length() > 200)
                    mline = "";
            }
        }
        vTaskDelay(pdMS_TO_TICKS(5));
    }
    return false;
}

// Wait for the '>' prompt of AT+SMPUB (it has no newline after it)
bool waitPrompt(uint32_t ms)
{
    uint32_t t0 = millis();
    while (millis() - t0 < ms)
    {
        while (MODEM.available())
        {
            char c = MODEM.read();
            if (c == '>')
            {
                mline = "";
                return true;
            }
            if (c == '\n')
            {
                if (mline.length())
                {
                    handleUrc(mline);
                    if (mline == "ERROR")
                    {
                        mline = "";
                        return false;
                    }
                }
                mline = "";
            }
            else if (c >= 32 && c < 127)
                mline += c;
        }
        vTaskDelay(pdMS_TO_TICKS(5));
    }
    return false;
}

bool at(const char *cmd, const char *expect = "OK", uint32_t ms = 2000, String *out = nullptr)
{
    MODEM.print(cmd);
    MODEM.print("\r\n");
    return waitFor(expect, ms, out);
}

// Keep asking "AT" for up to forMs. A module that is still starting up (e.g. just after a
// power dip) can take several seconds to answer, and PWRKEY is a TOGGLE: pulsing it while the
// module is actually on would switch it OFF. So only give up after a generous wait.
bool modemAlive(unsigned long forMs = 3000)
{
    unsigned long until = millis() + forMs;
    do
    {
        if (at("AT", "OK", 1000))
            return true;
    } while ((long)(until - millis()) > 0);
    return false;
}

bool publishText(const char *topic, const char *text);
void sendStatus();

bool bringUp()
{
    char buf[160]; // fits the 64-character flespi token
    logNet("checking modem...");
    if (!modemAlive(12000))
    { // 12 s: long enough for a module that is mid-boot to say OK
        logNet("no answer for 12 s - switching modem ON (PWRKEY)");
        digitalWrite(PWRKEY, HIGH);
        vTaskDelay(pdMS_TO_TICKS(1500));
        digitalWrite(PWRKEY, LOW);
        waitFor("RDY", 15000);
        vTaskDelay(pdMS_TO_TICKS(3000));
        if (!modemAlive())
        {
            logNet("modem not answering");
            return false;
        }
    }
    at("ATE0");       // no echo: cleaner replies
    at("AT+CNMP=13"); // 2G (GSM) only - see report 3-5

    logNet("waiting for network registration...");
    bool reg = false;
    for (int i = 0; i < 30 && !reg; i++)
    {
        String r;
        at("AT+CREG?", "OK", 2000, &r);
        if (r.indexOf("+CREG: 0,1") >= 0 || r.indexOf("+CREG: 0,5") >= 0)
            reg = true;
        else
            vTaskDelay(pdMS_TO_TICKS(2000));
    }
    if (!reg)
    {
        logNet("not registered");
        return false;
    }
    {
        String r;
        at("AT+CSQ", "OK", 2000, &r);
        r.trim();
        r.replace("\n", " ");
        Serial.printf("[NET] registered, %s\n", r.c_str());
    }

    snprintf(buf, sizeof(buf), "AT+CNCFG=0,1,\"%s\"", APN);
    at(buf);
    String r;
    at("AT+CNACT?", "OK", 2000, &r);
    if (r.indexOf("+CNACT: 0,1") < 0)
    {
        logNet("opening data session...");
        at("AT+CNACT=0,1", "OK", 5000);
        waitFor("+APP PDP: 0,ACTIVE", 20000);
        r = "";
        at("AT+CNACT?", "OK", 2000, &r);
        if (r.indexOf("+CNACT: 0,1") < 0)
        {
            logNet("no data session (data plan? signal?)");
            return false;
        }
    }
    {
        int p = r.indexOf("+CNACT: 0,1,");
        String ip = (p >= 0) ? r.substring(p + 12, r.indexOf('\n', p)) : "?";
        Serial.printf("[NET] data session up, IP %s\n", ip.c_str());
    }

    at("AT+SMDISC", "OK", 3000); // clear any old MQTT session
    snprintf(buf, sizeof(buf), "AT+SMCONF=\"URL\",\"%s\",%d", MQTT_HOST, MQTT_PORT);
    at(buf);
    snprintf(buf, sizeof(buf), "AT+SMCONF=\"CLIENTID\",\"%s\"", DEVICE_ID);
    at(buf);
    // flespi login: the token is the username, the password is empty
    snprintf(buf, sizeof(buf), "AT+SMCONF=\"USERNAME\",\"%s\"", MQTT_USER);
    if (!at(buf))
        logNet("module refused the USERNAME (token too long?)");
    snprintf(buf, sizeof(buf), "AT+SMCONF=\"PASSWORD\",\"%s\"", MQTT_PASS);
    at(buf);
    at("AT+SMCONF=\"KEEPTIME\",60");
    at("AT+SMCONF=\"CLEANSS\",1");
    Serial.printf("[NET] connecting to MQTT %s:%d as %s...\n", MQTT_HOST, MQTT_PORT, DEVICE_ID);
    if (!at("AT+SMCONN", "OK", 30000))
    {
        logNet("MQTT connect failed (token? ACL? port?)");
        return false;
    }
    netUp = true;
    sendStatus();
    return true;
}

// Hardware report, once per connection: lets the dashboard show which board, modem and SIM
// this unit is (and warn if one is swapped). Identification only - the token grants access.
String atValue(const char *cmd)
{
    String r, v;
    at(cmd, "OK", 2000, &r);
    r.replace("OK", "");
    r.replace("+CCID:", "");
    for (char c : r)
        if (isalnum((unsigned char)c))
            v += c; // keep the number only
    return v.substring(0, 22);
}

void sendStatus()
{
    uint8_t b[6];
    esp_read_mac(b, ESP_MAC_WIFI_STA); // factory MAC, no Wi-Fi needed
    char mac[18];
    snprintf(mac, sizeof(mac), "%02X:%02X:%02X:%02X:%02X:%02X", b[0], b[1], b[2], b[3], b[4], b[5]);
    String imei = atValue("AT+GSN");
    String iccid = atValue("AT+CCID");
    char json[160];
    snprintf(json, sizeof(json), "{\"mac\":\"%s\",\"imei\":\"%s\",\"iccid\":\"%s\",\"fw\":\"%s\"}",
             mac, imei.c_str(), iccid.c_str(), FW_VERSION);
    if (publishText(TOPIC_STATUS.c_str(), json))
        logNet("hardware report sent");
}

bool publishText(const char *topic, const char *text)
{
    char cmd[120];
    snprintf(cmd, sizeof(cmd), "AT+SMPUB=\"%s\",%d,1,0", topic, (int)strlen(text));
    MODEM.print(cmd);
    MODEM.print("\r\n");
    if (!waitPrompt(5000))
        return false;
    MODEM.print(text);
    return waitFor("OK", 15000);
}

bool publish(const Msg &m) { return publishText(TOPIC_EVENTS.c_str(), m.line); }

void modemTask(void *)
{
    MODEM.begin(9600, SERIAL_8N1, MODEM_RX, MODEM_TX);
    Msg m;
    bool have = false;
    for (;;)
    {
        if (!netUp)
        {
            if (!bringUp())
            {
                logNet("bring-up failed - retrying in 20 s (records wait in the queue)");
                vTaskDelay(pdMS_TO_TICKS(20000));
                continue;
            }
            Serial.printf("[NET] ONLINE - %u record(s) waiting\n", (unsigned)uxQueueMessagesWaiting(outQ));
        }
        if (!have)
        {
            if (xQueueReceive(outQ, &m, pdMS_TO_TICKS(500)) == pdTRUE)
                have = true;
            else
            {
                waitFor(nullptr, 20);
                continue;
            } // idle: still notice dropped sessions
        }
        if (publish(m))
        {
            sentCount++;
            Serial.printf("[NET] sent #%lu\n", sentCount);
            if (m.locFix)
            {
                whiteBlinking = true;
                whiteBackOnAt = millis() + HEARTBEAT_MS;
            } // heartbeat = really sent
            if (m.uid[0])
                pendingRemove(m.uid); // this card can be queued again on its next tap
            have = false;
        }
        else
        {
            logNet("send failed - reconnecting (record kept)");
            netUp = false;
        }
    }
}

// =====================================================================
// ---------- why did the ESP32 last restart? ----------
// Saved in flash (survives power-off), so it can be read later without a laptop attached.
// A BROWNOUT means the 5 V supply dipped too low (e.g. when the SIM7070G transmits on a shared
// power bank). Power-on = power was fully removed, or EN/reset was pressed.
const char *resetName(esp_reset_reason_t r)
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

void reportLastReset()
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
    pinMode(LED_GREEN, OUTPUT);
    pinMode(LED_RED, OUTPUT);
    pinMode(LED_STATUS, OUTPUT);
    pinMode(BUZZER, OUTPUT);
    digitalWrite(BUZZER, HIGH);       // silent until PWM takes over
    ledcSetup(BUZZ_CH, BUZZ_FREQ, 8); // 2.7 kHz, 8-bit duty
    ledcAttachPin(BUZZER, BUZZ_CH);
    buzzerOn(false);
    soundTicker.attach_ms(5, soundTick);
    pinMode(BUTTON, INPUT_PULLUP);
    reportLastReset();

    GPS.setRxBufferSize(1024);
    GPS.begin(9600, SERIAL_8N1, 16, 17);

    Serial.println("=== TapTrace 11: reader QUEUE (naive) ===");
    outQ = xQueueCreate(40, sizeof(Msg));
    xTaskCreatePinnedToCore(modemTask, "modem", 8192, nullptr, 1, nullptr, 0);

    startPn532();
    tuneNfc();
    Serial.println("EVENT,uid,trip,lat,lng,sats,uptime_ms   ([NET] lines = network status)");
    ledTicker.attach_ms(20, updateWhite);
    PLAY(SND_START);
}

void loop()
{
    feedGps();
    fixOk = gps.location.isValid() && gps.location.age() < 3000;

    bool b = digitalRead(BUTTON);
    if (b != lastBtn)
    {
        delay(30);
        b = digitalRead(BUTTON);
        if (b != lastBtn)
        {
            lastBtn = b;
            if (b == LOW)
            {
                tripActive = !tripActive;
                report(tripActive ? "TRIP_START" : "TRIP_END");
                nextLocAt = millis() + LOCATION_EVERY_MS;
                whiteBlinking = false;
                if (tripActive)
                    PLAY(SND_START);
                else
                    PLAY(SND_END); // 3 beeps at the end, not 2, so it can't be confused with a tap
            }
        }
    }

    // ---- read a card (if any) ----
    uint8_t uid[7];
    uint8_t len = 0;
    unsigned long pollStart = millis();
    bool gotCard = nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &len, nfcReadTimeoutMs);
    uint32_t pollMs = millis() - pollStart;
    String id = gotCard ? uidToHex(uid, len) : "";

    // Self-healing: a normal check takes ~20 ms. If the PN532 or its I2C bus gets stuck, every
    // check stalls for seconds and taps are lost. Two slow checks in a row -> restart the PN532
    // at once (bus recovery + re-initialise, ~1 s) instead of waiting for the slow health check.
    if (pollMs > 300)
    {
        if (++slowChecks >= 2)
        {
            Serial.printf("[NFC] checks stalled (%u ms) - restarting the PN532\n", (unsigned)pollMs);
            startPn532();
            slowChecks = 0;
            misses = 0;
            return; // start the next loop pass fresh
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
        checksInWindow = 0;
        readsInWindow = 0;
        windowFrom = millis();
    }

    // ---- presence: is this a NEW arrival? (cards resting on the lid don't count again) ----
    bool newTap = false;
    if (gotCard)
    {
        misses = 0;
        int found = -1;
        for (int i = 0; i < presentCount; i++)
            if (id == present[i].uid)
                found = i;
        if (found >= 0)
        {
            present[found].missed = -1;
            present[found].lastSeen = millis();
        } // still present
        else
        {
            newTap = true;
            if (presentCount < MAX_PRESENT)
            {
                strncpy(present[presentCount].uid, id.c_str(), 15);
                present[presentCount].uid[15] = 0;
                present[presentCount].missed = -1;
                present[presentCount].lastSeen = millis();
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
            startPn532();
        }
    }
    for (int i = presentCount - 1; i >= 0; i--)
    { // forget cards that have been lifted away
        if (++present[i].missed >= ABSENT_POLLS && millis() - present[i].lastSeen >= ABSENT_MS)
        {
            presentCount--;
            present[i] = present[presentCount];
        }
    }

    // ---- a new tap: queue it and say so ----
    if (newTap)
    {
        Serial.printf("[NFC] card read in %u ms\n", (unsigned)pollMs);
        tapLedsOff();
        if (queueTap(id))
        {
            digitalWrite(LED_GREEN, HIGH);
            PLAY(SND_QUEUED); // in the queue: green + fast double beep
        }
        else
        {
            digitalWrite(LED_RED, HIGH);
            PLAY(SND_PROBLEM); // not in the queue: red + long beep
        }
        tapLedOff.once_ms(400, tapLedsOff); // lights go off on a timer, no waiting
    }

    feedGps();

    if (tripActive && (long)(millis() - nextLocAt) >= 0)
    {
        nextLocAt += LOCATION_EVERY_MS;
        if ((long)(millis() - nextLocAt) >= 0)
            nextLocAt = millis() + LOCATION_EVERY_MS;
        report("LOCATION");
    }
}

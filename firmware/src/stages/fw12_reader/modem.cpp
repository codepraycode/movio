#include "modem.h"
#include "shared.h"
#include "records.h"
#include <esp_system.h>
#include "secrets.h" // MQTT_HOST, MQTT_PORT, MQTT_USER (flespi token), MQTT_PASS, DEVICE_ID, APN - gitignored

// Topics (CLAUDE.md §9.2), all under movio/taptrace/<DEVICE_ID>/. DEVICE_ID is the unit's
// registered code, e.g. "taptrace-01"; the flespi token only allows this unit's own topics.
//   events  reader -> backend: one CSV line per record
//   status  reader -> backend: hardware report on each connect
//   config  backend -> reader: registration state, RETAINED (arrives on every connect)
//   cmd     backend -> reader: remote checks ("<id> <command> [args]")
//   health  reader -> backend: JSON every 60 s and right after connect
//   diag    reader -> backend: console lines "<id> <text>" answering cmd
static const String TOPIC_BASE = String("movio/taptrace/") + DEVICE_ID;
static const String TOPIC_EVENTS = TOPIC_BASE + "/events";
static const String TOPIC_STATUS = TOPIC_BASE + "/status";
static const String TOPIC_CONFIG = TOPIC_BASE + "/config";
static const String TOPIC_CMD = TOPIC_BASE + "/cmd";
static const String TOPIC_HEALTH = TOPIC_BASE + "/health";
static const String TOPIC_DIAG = TOPIC_BASE + "/diag";

QueueHandle_t inQ, ctlQ;
volatile int csqNow = 99;
volatile bool justConnected = false;

// Why the connection went down, for the fault watch (watch.cpp). Written here (core 0), read by loop().
volatile unsigned long netDrops = 0, modemPowerEvents = 0, netDownAt = 0;
volatile bool modemPowerFlag = false;
char netDropWhy[48] = "";
static bool everUp = false;                 // connected at least once since start-up
static bool powerCounted = false;           // this outage's modem restart is already counted
static unsigned long ownPulseAt = 0;        // we pulsed PWRKEY ourselves: its "RDY" is expected

// The connection is gone. power = the modem itself restarted or was off (not just the network).
static void netLost(const char *why, bool power)
{
    if (netUp)
    {
        netDrops++;
        netDownAt = millis();
        strncpy(netDropWhy, why, sizeof(netDropWhy) - 1);
    }
    if (power && everUp && !powerCounted)
    {
        powerCounted = true;
        modemPowerEvents++;
        strncpy(netDropWhy, why, sizeof(netDropWhy) - 1);
        modemPowerFlag = true;
    }
    netUp = false;
}
static HardwareSerial MODEM(1);
static String mline; // the modem line being read

static void logNet(const char *s) { Serial.printf("[NET] %s\n", s); }

// An incoming MQTT message. The module prints it as one line, wherever it happens to be
// (even between a command and its OK):   +SMSUB: "<topic>","<payload>"
// The payload itself contains quotes (JSON), so we split at the FIRST "," after the topic and
// drop the last quote. Bench check (plan F2): the exact format on our SIM7070G.
static void handleIncoming(const String &l)
{
    String rest = l.substring(8); // after "+SMSUB: "
    rest.trim();
    int sep = rest.indexOf("\",\"");
    if (!rest.startsWith("\"") || sep < 0)
    {
        Serial.printf("[NET] incoming message in an unknown format: %s\n", l.c_str());
        return;
    }
    String topic = rest.substring(1, sep);
    String payload = rest.substring(sep + 3);
    if (payload.endsWith("\""))
        payload.remove(payload.length() - 1);

    Inbound in;
    if (topic == TOPIC_CONFIG)
        in.isConfig = true;
    else if (topic == TOPIC_CMD)
        in.isConfig = false;
    else
    {
        Serial.printf("[NET] message on an unexpected topic ignored: %s\n", topic.c_str());
        return;
    }
    strncpy(in.payload, payload.c_str(), sizeof(in.payload) - 1);
    in.payload[sizeof(in.payload) - 1] = 0;
    if (xQueueSend(inQ, &in, 0) != pdTRUE)
        logNet("incoming queue full - message dropped");
}

// Lines the module sends on its own (not as an answer to a command).
// Returns true if the line was an incoming MQTT message: the caller must then NOT treat it as
// part of a command's answer (a payload could contain "OK" or "ERROR", or spoil the IMEI).
static bool handleUrc(const String &l)
{
    if (l.startsWith("+SMSUB: "))
    {
        handleIncoming(l);
        return true;
    }
    bool dropped = l.indexOf("+APP PDP: 0,DEACTIVE") >= 0 // data session closed
                   || l.startsWith("+SMSTATE: 0")         // MQTT session closed (e.g. by the broker)
                   || l == "NORMAL POWER DOWN" || l == "RDY"; // module switched off / restarted
    if (dropped)
    {
        if (netUp) // say why, so an unexpected reconnect can be explained from the log
            Serial.printf("[NET] connection lost: modem said \"%s\"\n", l.c_str());
        bool power = (l == "NORMAL POWER DOWN" || l == "RDY") && !(ownPulseAt && millis() - ownPulseAt < 20000);
        char why[48];
        snprintf(why, sizeof(why), "modem said \"%s\"", l.c_str());
        netLost(why, power);
    }
    return false;
}

// Read modem lines until one contains `expect` (true), ERROR (false) or timeout (false).
static bool waitFor(const char *expect, uint32_t ms, String *out = nullptr)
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
                    if (handleUrc(l))
                        continue; // an incoming message, not part of the answer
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
                if (mline.length() > 400) // topic + 200-byte payload fit easily
                    mline = "";
            }
        }
        vTaskDelay(pdMS_TO_TICKS(5));
    }
    return false;
}

// Wait for the '>' prompt of AT+SMPUB (it has no newline after it)
static bool waitPrompt(uint32_t ms)
{
    uint32_t t0 = millis();
    while (millis() - t0 < ms)
    {
        while (MODEM.available())
        {
            char c = MODEM.read();
            // The prompt starts a line. A '>' in the middle of a line belongs to some other text
            // (e.g. an incoming message arriving at the same moment), so it is not the prompt.
            if (c == '>' && mline.length() == 0)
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
            else if (c >= 32 && c < 127 && mline.length() < 400)
                mline += c;
        }
        vTaskDelay(pdMS_TO_TICKS(5));
    }
    return false;
}

static bool at(const char *cmd, const char *expect = "OK", uint32_t ms = 2000, String *out = nullptr)
{
    MODEM.print(cmd);
    MODEM.print("\r\n");
    return waitFor(expect, ms, out);
}

// Keep asking "AT" for up to forMs. A module that is still starting up (e.g. just after a
// power dip) can take several seconds to answer, and PWRKEY is a TOGGLE: pulsing it while the
// module is actually on would switch it OFF. So only give up after a generous wait.
static bool modemAlive(unsigned long forMs = 3000)
{
    unsigned long until = millis() + forMs;
    do
    {
        if (at("AT", "OK", 1000))
            return true;
    } while ((long)(until - millis()) > 0);
    return false;
}

// qos 1 = the broker confirms (records, status); qos 0 = fire and forget (health, diag)
static bool publishText(const char *topic, const char *text, int qos = 1)
{
    char cmd[120];
    snprintf(cmd, sizeof(cmd), "AT+SMPUB=\"%s\",%d,%d,0", topic, (int)strlen(text), qos);
    MODEM.print(cmd);
    MODEM.print("\r\n");
    if (!waitPrompt(5000))
        return false;
    MODEM.print(text);
    return waitFor("OK", 15000);
}

// Hardware report, once per connection: lets the dashboard show which board, modem and SIM
// this unit is (and warn if one is swapped). Identification only - the token grants access.
static String atValue(const char *cmd)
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

static void sendStatus()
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

// Network time: '+CCLK: "26/12/03,19:20:31+04"' = local time and the zone in quarter hours.
// Gives unix seconds (UTC), or 0 if the module has no network time.
static uint32_t parseCclk(const String &r)
{
    int p = r.indexOf("+CCLK: \"");
    if (p < 0)
        return 0;
    int yy, mo, dd, hh, mi, ss, tz;
    char sign;
    if (sscanf(r.c_str() + p + 8, "%d/%d/%d,%d:%d:%d%c%d", &yy, &mo, &dd, &hh, &mi, &ss, &sign, &tz) != 8)
        return 0;
    // Two-digit year: 25-69 = 2025-2069. SIMCom modules say 80/01/06 (1980) when they have no
    // network time, and other defaults sit in the 2000s, so both ends are refused.
    if (yy < 25 || yy > 69 || mo < 1 || mo > 12 || dd < 1 || dd > 31)
        return 0;
    // days since 1970-01-01 (Howard Hinnant's days_from_civil)
    int y = 2000 + yy - (mo <= 2);
    int era = y / 400;
    int yoe = y - era * 400;
    int doy = (153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5 + dd - 1;
    int doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    long days = (long)era * 146097 + doe - 719468;
    long local = days * 86400L + hh * 3600L + mi * 60L + ss;
    long offset = (long)tz * 15 * 60 * (sign == '-' ? -1 : 1);
    return (uint32_t)(local - offset);
}

static void readClock()
{
    String r;
    if (!at("AT+CCLK?", "OK", 2000, &r))
        return;
    uint32_t t = parseCclk(r);
    if (t)
    {
        clockSet(t);
        Serial.printf("[NET] network time %lu (unix, UTC)\n", (unsigned long)t);
    }
    else
        logNet("no network time yet - records carry ts 0 (the backend uses its own time)");
}

// Signal strength for the health report: "+CSQ: 27,99" -> 27 (99 = unknown).
static void readCsq()
{
    String r;
    if (!at("AT+CSQ", "OK", 2000, &r))
        return;
    int p = r.indexOf("+CSQ: ");
    if (p >= 0)
        csqNow = r.substring(p + 6).toInt();
}

static bool bringUp()
{
    char buf[160]; // fits the 64-character flespi token
    logNet("checking modem...");
    if (!modemAlive(12000))
    { // 12 s: long enough for a module that is mid-boot to say OK
        logNet("no answer for 12 s - switching modem ON (PWRKEY)");
        netLost("modem was off (no answer for 12 s)", true); // counted only after the first connection
        ownPulseAt = millis();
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
    at("AT+CLTS=1");  // take the time from the network (read with AT+CCLK? once registered)

    logNet("waiting for network registration...");
    bool reg = false;
    for (int i = 0; i < 60 && !reg; i++) // up to ~120 s: a freshly powered module once needed more than 60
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
        int p = r.indexOf("+CSQ: ");
        if (p >= 0)
            csqNow = r.substring(p + 6).toInt();
        r.trim();
        r.replace("\n", " ");
        Serial.printf("[NET] registered, %s\n", r.c_str());
    }
    readClock();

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
    everUp = true;
    powerCounted = false;
    // Subscribe BEFORE sending status: the backend answers a status with a fresh config, and the
    // retained config arrives as soon as the subscription is made.
    snprintf(buf, sizeof(buf), "AT+SMSUB=\"%s\",1", TOPIC_CONFIG.c_str());
    if (!at(buf, "OK", 10000))
        logNet("subscribe to config refused - check the unit's flespi token rules (CLAUDE.md 9.5)");
    snprintf(buf, sizeof(buf), "AT+SMSUB=\"%s\",1", TOPIC_CMD.c_str());
    if (!at(buf, "OK", 10000))
        logNet("subscribe to cmd refused - check the unit's flespi token rules (CLAUDE.md 9.5)");
    sendStatus();
    justConnected = true; // loop() sends a health report at once
    return true;
}

static void modemTask(void *)
{
    MODEM.begin(9600, SERIAL_8N1, MODEM_RX, MODEM_TX);
    Msg m;
    Outbound o;
    bool have = false, haveCtl = false;
    unsigned long lastCtlAt = 0, lastCsqAt = millis();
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
        // 1. records first: taps and trips matter most; then the latest location
        if (!have && xQueueReceive(outQ, &m, 0) == pdTRUE)
            have = true;
        if (!have && xQueueReceive(locQ, &m, 0) == pdTRUE)
            have = true;
        if (!have)
        {
            // 2. health and console lines, at most one per second (keeps 2G free for records)
            if (!haveCtl && millis() - lastCtlAt >= 1000 && xQueueReceive(ctlQ, &o, 0) == pdTRUE)
                haveCtl = true;
            if (haveCtl)
            {
                const String &topic = o.isHealth ? TOPIC_HEALTH : TOPIC_DIAG;
                if (publishText(topic.c_str(), o.text, 0))
                {
                    haveCtl = false;
                    lastCtlAt = millis();
                }
                else
                {
                    logNet("send failed - reconnecting (line kept)");
                    netLost("a send failed", false);
                }
                continue;
            }
            // 3. signal strength every 30 s
            if (millis() - lastCsqAt >= 30000)
            {
                lastCsqAt = millis();
                readCsq();
                continue;
            }
            waitFor(nullptr, 20); // idle: still read incoming messages and notice dropped sessions
            continue;
        }
        if (publishText(TOPIC_EVENTS.c_str(), m.line))
        {
            sentCount++;
            Serial.printf("[NET] sent #%lu\n", sentCount);
            if (m.locFix)
            { // heartbeat = really sent
                whiteBlinking = true;
                whiteBackOnAt = millis() + HEARTBEAT_MS;
            }
            if (m.uid[0])
                pendingRemove(m.uid); // this card can be queued again on its next tap
            have = false;
        }
        else
        {
            logNet("send failed - reconnecting (record kept)");
            netLost("a send failed", false);
        }
    }
}

void modemStart()
{
    inQ = xQueueCreate(4, sizeof(Inbound));
    ctlQ = xQueueCreate(12, sizeof(Outbound));
    xTaskCreatePinnedToCore(modemTask, "modem", 8192, nullptr, 1, nullptr, 0);
}

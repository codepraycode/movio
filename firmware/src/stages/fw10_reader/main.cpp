// TapTrace 10 - Reader ONLINE: the reader core (07) + sending every record over MTN 2G by MQTT.
// Two jobs run side by side (FreeRTOS):
//   loop()     (core 1): card reader, button, GPS, lights, buzzer -> makes records, puts them in a queue
//   modemTask  (core 0): switches the SIM7070G on, registers, opens data, connects MQTT,
//                        then publishes queued records one by one; reconnects by itself if anything drops.
// So a slow network never freezes the card reader, and records made while offline wait in the queue.
// Lights: green = boarded, red = refused / no trip.
//         white: off = no trip; fast flash = no GPS fix;
//                steady with a short blink-off = a LOCATION with a fix was SENT to the server.
//                (steady with no blinks = trip running but nothing getting through -> check network)
#include <Arduino.h>
#include <Wire.h>
#include <PN532_I2C.h>
#include <PN532.h>
#include <TinyGPSPlus.h>
#include <Ticker.h>
#include <Preferences.h>
#include <esp_system.h>

// ---------- settings ----------
const char* APN         = "web.gprs.mtnnigeria.net";
const char* BROKER      = "test.mosquitto.org";
const int   BROKER_PORT = 1883;
const char* CLIENT_ID   = "movio-tt7k3q-r1";
const char* TOPIC       = "movio/futa-tt7k3q/reader1";
const char* ALLOWED[]   = { "C137606A", "61F3FFB0" };
const int   N_ALLOWED   = sizeof(ALLOWED) / sizeof(ALLOWED[0]);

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
Ticker ledTicker;

struct Msg { char line[112]; bool locFix; };
QueueHandle_t outQ;

volatile bool tripActive = false, fixOk = false, netUp = false;
volatile bool whiteBlinking = false;
volatile unsigned long whiteBackOnAt = 0;
volatile unsigned long sentCount = 0, droppedCount = 0;
bool lastBtn = HIGH;
unsigned long nextLocAt = 0;
int misses = 0;                 // polls without a card, for the PN532 health check

// Card presence: a resting card is seen on EVERY poll (~10 per second). The reader turns one
// physical tap into exactly ONE event: report when a card ARRIVES, then treat it as present
// until it has been missing for ABSENT_POLLS polls in a row (~0.3 s). Any later arrival is a
// new tap and is reported at once, even the same card. Deciding what a quick re-tap MEANS
// (double charge, tap-out, ignore) is the backend's job, not the reader's.
const int ABSENT_POLLS = 3;
bool cardPresent = false;
String presentUid = "";
int absentPolls = 0;

// NFC timing measurement (diagnostic): how long each poll takes, so slowness can be traced to
// the I2C link (long polls) or to reading range (short polls, card simply not in range yet).
uint32_t pollCount = 0, pollSumMs = 0, slowestEmptyMs = 0;
unsigned long statsFrom = 0;
void printNfcStats(const char* why) {
  if (pollCount == 0) return;
  Serial.printf("[NFC] %s | last %lu s: %u polls, avg %u ms, slowest empty poll %u ms\n", why,
                (millis() - statsFrom) / 1000, (unsigned)pollCount, (unsigned)(pollSumMs / pollCount),
                (unsigned)slowestEmptyMs);
}
void resetNfcStats() { pollCount = 0; pollSumMs = 0; slowestEmptyMs = 0; statsFrom = millis(); }

// =====================================================================
//                          READER SIDE (core 1)
// =====================================================================
void beep(int n, int ms = 120) {
  for (int i = 0; i < n; i++) {
    tone(BUZZER, BUZZ_FREQ, ms); delay(ms + 10); noTone(BUZZER); digitalWrite(BUZZER, HIGH); delay(110);
  }
}
void feedGps() { while (GPS.available()) gps.encode(GPS.read()); }

String uidToHex(const uint8_t* uid, uint8_t len) {
  String s;
  for (uint8_t i = 0; i < len; i++) { if (uid[i] < 0x10) s += "0"; s += String(uid[i], HEX); }
  s.toUpperCase();
  return s;
}
bool isAllowed(const String& id) {
  for (int i = 0; i < N_ALLOWED; i++) if (id.equalsIgnoreCase(ALLOWED[i])) return true;
  return false;
}

void recoverI2C() {
  Wire.end();
  pinMode(SDA_PIN, INPUT_PULLUP);
  pinMode(SCL_PIN, OUTPUT_OPEN_DRAIN);
  for (int i = 0; i < 9 && digitalRead(SDA_PIN) == LOW; i++) {
    digitalWrite(SCL_PIN, LOW); delayMicroseconds(10); digitalWrite(SCL_PIN, HIGH); delayMicroseconds(10);
  }
  pinMode(SDA_PIN, OUTPUT_OPEN_DRAIN);
  digitalWrite(SDA_PIN, LOW); delayMicroseconds(10);
  digitalWrite(SCL_PIN, HIGH); delayMicroseconds(10);
  digitalWrite(SDA_PIN, HIGH); delayMicroseconds(10);
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(100000);
  Wire.setTimeOut(25);
}
void startPn532() {
  int attempt = 0;
  while (true) {
    attempt++; recoverI2C(); delay(50);
    if (nfc.getFirmwareVersion()) {
      nfc.setPassiveActivationRetries(0x02); nfc.SAMConfig();
      Serial.printf("PN532 ready (attempt %d)\n", attempt);
      return;
    }
    Serial.printf("PN532 not answering (attempt %d) - retrying\n", attempt);
    digitalWrite(LED_RED, HIGH); delay(250); digitalWrite(LED_RED, LOW); delay(250);
  }
}

// One record per event: EVENT,uid,allowed,lat,lng,sats,uptime_ms -> printed AND queued for sending
void report(const char* event, const String& uid, bool allowed) {
  Msg m;
  bool fix = gps.location.isValid() && gps.location.age() < 3000;
  if (fix)
    snprintf(m.line, sizeof(m.line), "%s,%s,%d,%.6f,%.6f,%u,%lu", event, uid.c_str(), allowed ? 1 : 0,
             gps.location.lat(), gps.location.lng(), (unsigned)gps.satellites.value(), millis());
  else
    snprintf(m.line, sizeof(m.line), "%s,%s,%d,NOFIX,NOFIX,0,%lu", event, uid.c_str(), allowed ? 1 : 0, millis());
  m.locFix = fix && strcmp(event, "LOCATION") == 0;
  Serial.println(m.line);
  if (xQueueSend(outQ, &m, 0) != pdTRUE) { droppedCount++; Serial.println("[NET] queue full - record dropped"); }
}

// White LED every 20 ms (timer, independent of loop)
void updateWhite() {
  if (whiteBlinking && (long)(millis() - whiteBackOnAt) >= 0) whiteBlinking = false;
  bool white;
  if (!tripActive)  white = false;
  else if (!fixOk)  white = (millis() / 250) % 2 == 0;
  else              white = !whiteBlinking;
  digitalWrite(LED_STATUS, white ? HIGH : LOW);
}

// =====================================================================
//                          MODEM SIDE (core 0)
// =====================================================================
String mline;

void logNet(const char* s) { Serial.printf("[NET] %s\n", s); }

void handleUrc(const String& l) {
  if (l.indexOf("+APP PDP: 0,DEACTIVE") >= 0) netUp = false;
  if (l.startsWith("+SMSTATE: 0")) netUp = false;
  if (l == "NORMAL POWER DOWN" || l == "RDY") netUp = false;
}

// Read modem lines until one contains `expect` (true), ERROR (false) or timeout (false).
bool waitFor(const char* expect, uint32_t ms, String* out = nullptr) {
  uint32_t t0 = millis();
  while (millis() - t0 < ms) {
    while (MODEM.available()) {
      char c = MODEM.read();
      if (c == '\r') continue;
      if (c == '\n') {
        if (mline.length()) {
          String l = mline; mline = "";
          handleUrc(l);
          if (out) { *out += l; *out += "\n"; }
          if (expect && l.indexOf(expect) >= 0) return true;
          if (l == "ERROR" || l.startsWith("+CME ERROR")) return false;
        }
      } else if (c >= 32 && c < 127) {
        mline += c;
        if (mline.length() > 200) mline = "";
      }
    }
    vTaskDelay(pdMS_TO_TICKS(5));
  }
  return false;
}

// Wait for the '>' prompt of AT+SMPUB (it has no newline after it)
bool waitPrompt(uint32_t ms) {
  uint32_t t0 = millis();
  while (millis() - t0 < ms) {
    while (MODEM.available()) {
      char c = MODEM.read();
      if (c == '>') { mline = ""; return true; }
      if (c == '\n') { if (mline.length()) { handleUrc(mline); if (mline == "ERROR") { mline = ""; return false; } } mline = ""; }
      else if (c >= 32 && c < 127) mline += c;
    }
    vTaskDelay(pdMS_TO_TICKS(5));
  }
  return false;
}

bool at(const char* cmd, const char* expect = "OK", uint32_t ms = 2000, String* out = nullptr) {
  MODEM.print(cmd); MODEM.print("\r\n");
  return waitFor(expect, ms, out);
}

// Keep asking "AT" for up to forMs. A module that is still starting up (e.g. just after a
// power dip) can take several seconds to answer, and PWRKEY is a TOGGLE: pulsing it while the
// module is actually on would switch it OFF. So only give up after a generous wait.
bool modemAlive(unsigned long forMs = 3000) {
  unsigned long until = millis() + forMs;
  do { if (at("AT", "OK", 1000)) return true; } while ((long)(until - millis()) > 0);
  return false;
}

bool bringUp() {
  char buf[128];
  logNet("checking modem...");
  if (!modemAlive(12000)) {   // 12 s: long enough for a module that is mid-boot to say OK
    logNet("no answer for 12 s - switching modem ON (PWRKEY)");
    digitalWrite(PWRKEY, HIGH); vTaskDelay(pdMS_TO_TICKS(1500)); digitalWrite(PWRKEY, LOW);
    waitFor("RDY", 15000);
    vTaskDelay(pdMS_TO_TICKS(3000));
    if (!modemAlive()) { logNet("modem not answering"); return false; }
  }
  at("ATE0");                 // no echo: cleaner replies
  at("AT+CNMP=13");           // 2G (GSM) only - see report 3-5

  logNet("waiting for network registration...");
  bool reg = false;
  for (int i = 0; i < 30 && !reg; i++) {
    String r; at("AT+CREG?", "OK", 2000, &r);
    if (r.indexOf("+CREG: 0,1") >= 0 || r.indexOf("+CREG: 0,5") >= 0) reg = true;
    else vTaskDelay(pdMS_TO_TICKS(2000));
  }
  if (!reg) { logNet("not registered"); return false; }
  { String r; at("AT+CSQ", "OK", 2000, &r); r.trim(); r.replace("\n", " "); Serial.printf("[NET] registered, %s\n", r.c_str()); }

  snprintf(buf, sizeof(buf), "AT+CNCFG=0,1,\"%s\"", APN); at(buf);
  String r; at("AT+CNACT?", "OK", 2000, &r);
  if (r.indexOf("+CNACT: 0,1") < 0) {
    logNet("opening data session...");
    at("AT+CNACT=0,1", "OK", 5000);
    waitFor("+APP PDP: 0,ACTIVE", 20000);
    r = ""; at("AT+CNACT?", "OK", 2000, &r);
    if (r.indexOf("+CNACT: 0,1") < 0) { logNet("no data session (data plan? signal?)"); return false; }
  }
  { int p = r.indexOf("+CNACT: 0,1,"); String ip = (p >= 0) ? r.substring(p + 12, r.indexOf('\n', p)) : "?";
    Serial.printf("[NET] data session up, IP %s\n", ip.c_str()); }

  at("AT+SMDISC", "OK", 3000);   // clear any old MQTT session
  snprintf(buf, sizeof(buf), "AT+SMCONF=\"URL\",\"%s\",%d", BROKER, BROKER_PORT); at(buf);
  snprintf(buf, sizeof(buf), "AT+SMCONF=\"CLIENTID\",\"%s\"", CLIENT_ID); at(buf);
  at("AT+SMCONF=\"KEEPTIME\",60");
  at("AT+SMCONF=\"CLEANSS\",1");
  logNet("connecting to MQTT broker...");
  if (!at("AT+SMCONN", "OK", 30000)) { logNet("MQTT connect failed"); return false; }
  netUp = true;
  return true;
}

bool publish(const Msg& m) {
  char cmd[100];
  snprintf(cmd, sizeof(cmd), "AT+SMPUB=\"%s\",%d,1,0", TOPIC, (int)strlen(m.line));
  MODEM.print(cmd); MODEM.print("\r\n");
  if (!waitPrompt(5000)) return false;
  MODEM.print(m.line);
  return waitFor("OK", 15000);
}

void modemTask(void*) {
  MODEM.begin(9600, SERIAL_8N1, MODEM_RX, MODEM_TX);
  Msg m; bool have = false;
  for (;;) {
    if (!netUp) {
      if (!bringUp()) { logNet("bring-up failed - retrying in 20 s (records wait in the queue)"); vTaskDelay(pdMS_TO_TICKS(20000)); continue; }
      Serial.printf("[NET] ONLINE - %u record(s) waiting\n", (unsigned)uxQueueMessagesWaiting(outQ));
    }
    if (!have) {
      if (xQueueReceive(outQ, &m, pdMS_TO_TICKS(500)) == pdTRUE) have = true;
      else { waitFor(nullptr, 20); continue; }   // idle: still notice dropped sessions
    }
    if (publish(m)) {
      sentCount++;
      Serial.printf("[NET] sent #%lu\n", sentCount);
      if (m.locFix) { whiteBlinking = true; whiteBackOnAt = millis() + HEARTBEAT_MS; }   // heartbeat = really sent
      have = false;
    } else {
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
const char* resetName(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON:   return "power-on (power removed, or EN pressed)";
    case ESP_RST_BROWNOUT:  return "BROWNOUT (supply dipped too low)";
    case ESP_RST_SW:        return "software restart";
    case ESP_RST_PANIC:     return "crash (panic)";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:       return "watchdog";
    default:                return "other";
  }
}

void reportLastReset() {
  esp_reset_reason_t why = esp_reset_reason();
  Preferences p;
  p.begin("boot", false);
  if (digitalRead(BUTTON) == LOW) {          // hold the trip button while powering on = clear counters
    p.clear();
    Serial.println("[BOOT] counters cleared (button held at start-up)");
  }
  uint32_t boots = p.getUInt("boots", 0) + 1;
  uint32_t brownouts = p.getUInt("brownouts", 0) + (why == ESP_RST_BROWNOUT ? 1 : 0);
  p.putUInt("boots", boots);
  p.putUInt("brownouts", brownouts);
  p.end();
  Serial.printf("[BOOT] last restart: %s | starts: %u | brownouts: %u\n", resetName(why), (unsigned)boots, (unsigned)brownouts);
  if (why == ESP_RST_BROWNOUT) {             // visible without a laptop: 3 slow red flashes at start-up
    for (int i = 0; i < 3; i++) { digitalWrite(LED_RED, HIGH); delay(300); digitalWrite(LED_RED, LOW); delay(300); }
  }
}

void setup() {
  // FIRST: hold PWRKEY's transistor off. Until this line runs, GPIO25 floats, and noise could
  // switch the transistor on; the module toggles only if PWRKEY is held > ~1 s, so keeping this
  // floating window short (no delay before it) means a restart can't switch the module off.
  // (A 10 kOhm base-emitter resistor is the hardware fix, planned for the soldered build.)
  pinMode(PWRKEY, OUTPUT); digitalWrite(PWRKEY, LOW);
  Serial.begin(115200);
  delay(1000);
  pinMode(LED_GREEN, OUTPUT); pinMode(LED_RED, OUTPUT); pinMode(LED_STATUS, OUTPUT);
  pinMode(BUZZER, OUTPUT); digitalWrite(BUZZER, HIGH);
  pinMode(BUTTON, INPUT_PULLUP);
  reportLastReset();

  GPS.setRxBufferSize(1024);
  GPS.begin(9600, SERIAL_8N1, 16, 17);

  Serial.println("=== TapTrace 10: reader ONLINE ===");
  outQ = xQueueCreate(40, sizeof(Msg));
  xTaskCreatePinnedToCore(modemTask, "modem", 8192, nullptr, 1, nullptr, 0);

  startPn532();
  Serial.println("EVENT,uid,allowed,lat,lng,sats,uptime_ms   ([NET] lines = network status)");
  ledTicker.attach_ms(20, updateWhite);
  beep(1);
}

void loop() {
  feedGps();
  fixOk = gps.location.isValid() && gps.location.age() < 3000;

  bool b = digitalRead(BUTTON);
  if (b != lastBtn) {
    delay(30);
    b = digitalRead(BUTTON);
    if (b != lastBtn) {
      lastBtn = b;
      if (b == LOW) {
        tripActive = !tripActive;
        report(tripActive ? "TRIP_START" : "TRIP_END", "", false);
        nextLocAt = millis() + LOCATION_EVERY_MS;
        whiteBlinking = false;
        beep(tripActive ? 1 : 2);
      }
    }
  }

  uint8_t uid[7]; uint8_t len = 0;
  unsigned long pollStart = millis();
  bool gotCard = nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &len, 100);
  uint32_t pollMs = millis() - pollStart;
  pollCount++; pollSumMs += pollMs;
  if (!gotCard && pollMs > slowestEmptyMs) slowestEmptyMs = pollMs;
  if (millis() - statsFrom >= 10000) { printNfcStats("polling"); resetNfcStats(); }

  if (gotCard) {
    misses = 0;
    absentPolls = 0;
    String id = uidToHex(uid, len);
    if (cardPresent && id == presentUid) {
      // same card still resting on the reader: already reported, nothing to do
    } else if (!tripActive) {
      cardPresent = true; presentUid = id;
      Serial.printf("[NFC] card read in %u ms\n", (unsigned)pollMs);
      report("TAP_NO_TRIP", id, false);
      digitalWrite(LED_RED, HIGH); beep(1, 600); digitalWrite(LED_RED, LOW);
    } else {
      cardPresent = true; presentUid = id;
      Serial.printf("[NFC] card read in %u ms\n", (unsigned)pollMs);
      bool ok = isAllowed(id);
      report("BOARDING", id, ok);
      int led = ok ? LED_GREEN : LED_RED;
      digitalWrite(led, HIGH); beep(ok ? 1 : 2); delay(300); digitalWrite(led, LOW);
    }
  } else {
    if (cardPresent && ++absentPolls >= ABSENT_POLLS) { cardPresent = false; presentUid = ""; }
    if (++misses >= 200) {            // ~20 s with no card: check the PN532 is still alive
      misses = 0;
      if (!nfc.getFirmwareVersion()) { Serial.println("PN532 stopped answering - recovering"); startPn532(); }
    }
  }

  feedGps();

  if (tripActive && (long)(millis() - nextLocAt) >= 0) {
    nextLocAt += LOCATION_EVERY_MS;
    if ((long)(millis() - nextLocAt) >= 0) nextLocAt = millis() + LOCATION_EVERY_MS;
    report("LOCATION", "", false);
  }
}

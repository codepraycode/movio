// TapTrace 03n - NFC LAB: measure and tune the PN532 on its own (no modem, no GPS).
//
// What it shows:
//   * every card ARRIVAL: UID + how long the read took
//   * every card LEAVE:   how long it was present + hit rate (share of polls that saw it).
//                         A hit rate below ~100 % while the card is held still = edge of range.
//   * every 10 s:         polls per second and how long an empty poll takes (speed of the link)
// Lights: GREEN stays ON while a card is in range (slide a card over the lid to map the
//         sweet spot without the laptop), 1 short beep on each arrival.
//
// Commands (type in the serial monitor, press Enter):
//   ?        show current settings and PN532 registers
//   r N      passive activation retries per poll (0-20, default 2)
//   t N      read timeout in ms (10-1000, default 100)
//   k N      I2C clock in kHz (100 or 400, default 100)
//   w N      I2C timeout in ms (5-1000, default 25)
//   g N      receiver gain step 0-7 (PN532 CIU_RFCfg RxGain; 0 = 18 dB ... 7 = 48 dB)
//   s        print statistics now      x   reset statistics
//   a        run the automatic latency experiment again (also runs at start-up)
#include <Arduino.h>
#include <Wire.h>
#include <PN532_I2C.h>
#include <PN532.h>
#include <esp_system.h>

const int SDA_PIN = 21, SCL_PIN = 22;
const int LED_GREEN = 26, LED_RED = 27, LED_STATUS = 14, BUZZER = 4, PWRKEY = 25;
const int BUZZ_FREQ = 2700;
const uint16_t REG_RFCFG = 0x6316;     // PN532 CIU_RFCfg: bits 6..4 = receiver gain (RxGain)
const int ABSENT_POLLS = 3;            // same presence rule as the reader firmware (~0.3 s)

PN532_I2C pn532i2c(Wire);
PN532 nfc(pn532i2c);

// settings (changeable at run time)
int retries = 2, readTimeoutMs = 100, i2cKHz = 100, wireTimeoutMs = 25;

// presence
bool present = false;
String presentUid = "";
int absentPolls = 0;
unsigned long arrivedAt = 0;
uint32_t pollsWhilePresent = 0, hitsWhilePresent = 0;

// statistics
uint32_t polls = 0, emptyPolls = 0, emptySumMs = 0, emptyMinMs = 999999, emptyMaxMs = 0;
uint32_t readSumMs = 0, reads = 0;
unsigned long statsFrom = 0;

void beep(int ms) { tone(BUZZER, BUZZ_FREQ, ms); delay(ms + 5); noTone(BUZZER); digitalWrite(BUZZER, HIGH); }

String uidToHex(const uint8_t* uid, uint8_t len) {
  String s;
  for (uint8_t i = 0; i < len; i++) { if (uid[i] < 0x10) s += "0"; s += String(uid[i], HEX); }
  s.toUpperCase();
  return s;
}

// Free a stuck bus (same sequence as the reader firmware): clock SCL until the PN532 lets go
// of SDA, then send a STOP so it abandons any half-finished transfer; then restart I2C.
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
  digitalWrite(SDA_PIN, HIGH); delayMicroseconds(10);   // STOP: SDA rises while SCL is high
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(i2cKHz * 1000UL);
  Wire.setTimeOut(wireTimeoutMs);
}

void startPn532() {
  for (int attempt = 1;; attempt++) {
    recoverI2C(); delay(50);
    uint32_t v = nfc.getFirmwareVersion();
    if (v) {
      nfc.SAMConfig();
      nfc.setPassiveActivationRetries((uint8_t)retries);
      Serial.printf("PN532 ready: chip PN5%02X, firmware %u.%u (attempt %d)\n",
                    (unsigned)((v >> 24) & 0xFF), (unsigned)((v >> 16) & 0xFF), (unsigned)((v >> 8) & 0xFF), attempt);
      return;
    }
    Serial.printf("PN532 not answering (attempt %d)\n", attempt);
    digitalWrite(LED_RED, HIGH); delay(250); digitalWrite(LED_RED, LOW); delay(250);
  }
}

int readGainStep() { return (int)((nfc.readRegister(REG_RFCFG) >> 4) & 0x07); }
const char* GAIN_DB[] = {"18", "23", "18", "23", "33", "38", "43", "48"};

void showSettings() {
  uint32_t rf = nfc.readRegister(REG_RFCFG);
  int step = (rf >> 4) & 0x07;
  Serial.println("---- settings ----");
  Serial.printf("retries r=%d | read timeout t=%d ms | I2C k=%d kHz | I2C timeout w=%d ms\n",
                retries, readTimeoutMs, i2cKHz, wireTimeoutMs);
  Serial.printf("CIU_RFCfg = 0x%02X -> receiver gain step g=%d (%s dB)\n", (unsigned)(rf & 0xFF), step, GAIN_DB[step]);
  Serial.println("commands: ?  r N  t N  k N  w N  g N  s  x");
}

void printStats(const char* why) {
  float secs = (millis() - statsFrom) / 1000.0f;
  if (secs < 0.5f || polls == 0) return;
  Serial.printf("[STATS %s] %.0f s: %u polls (%.1f per s)", why, secs, (unsigned)polls, polls / secs);
  if (emptyPolls) Serial.printf(" | empty poll avg %u ms (min %u, max %u)",
                                (unsigned)(emptySumMs / emptyPolls), (unsigned)emptyMinMs, (unsigned)emptyMaxMs);
  if (reads) Serial.printf(" | card read avg %u ms over %u reads", (unsigned)(readSumMs / reads), (unsigned)reads);
  Serial.println();
}
void resetStats() {
  polls = emptyPolls = emptySumMs = emptyMaxMs = readSumMs = reads = 0;
  emptyMinMs = 999999; statsFrom = millis();
}

// ---------- automatic latency experiment (runs at start-up; command 'a' runs it again) ----------
// Keep cards AWAY while it runs. Measures how long an empty poll takes under each setting, and
// times the two halves of one poll (send command + ACK, then wait for the reply).
void applySettings(int r, int t, int w, int k) {
  retries = r; readTimeoutMs = t; wireTimeoutMs = w; i2cKHz = k;
  Wire.setClock(k * 1000UL); Wire.setTimeOut(w);
  nfc.setPassiveActivationRetries((uint8_t)r);
}
uint32_t avgEmptyPoll(int n) {
  uint32_t sum = 0; uint8_t uid[7], len;
  for (int i = 0; i < n; i++) {
    unsigned long t0 = millis();
    nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &len, readTimeoutMs);
    sum += millis() - t0;
  }
  return sum / n;
}
void stepTiming(const char* label) {
  uint8_t cmd[3] = {0x4A, 1, 0x00};          // InListPassiveTarget, 1 card, ISO14443A
  uint8_t buf[64];
  unsigned long t0 = millis();
  int8_t w = pn532i2c.writeCommand(cmd, 3);
  unsigned long tCmd = millis() - t0;
  t0 = millis();
  int16_t r = pn532i2c.readResponse(buf, sizeof(buf), readTimeoutMs);
  unsigned long tResp = millis() - t0;
  unsigned long t1 = micros();
  Wire.requestFrom((uint8_t)0x24, (uint8_t)7); while (Wire.available()) Wire.read();
  unsigned long tBare = micros() - t1;
  Serial.printf("   %-10s command+ACK %lu ms (rc %d) | wait for reply %lu ms (rc %d) | one bare I2C read %lu us\n",
                label, tCmd, w, tResp, r, tBare);
}
void runExperiment() {
  struct Cfg { const char* name; int r, t, w, k; };
  const Cfg cfgs[] = {
    {"baseline  r2 t100 w25 k100", 2, 100, 25, 100},
    {"t 20      (reply wait)",     2,  20, 25, 100},
    {"w 5       (I2C timeout)",    2, 100,  5, 100},
    {"r 0       (PN532 retries)",  0, 100, 25, 100},
    {"k 400     (I2C speed)",      2, 100, 25, 400},
    {"ALL FOUR  r0 t20 w5 k400",   0,  20,  5, 400},
  };
  Serial.println("\n=== LATENCY EXPERIMENT (keep cards away) ===");
  for (const Cfg& c : cfgs) {
    applySettings(c.r, c.t, c.w, c.k); delay(50);
    uint32_t avg = avgEmptyPoll(5);
    Serial.printf("%-28s -> empty poll avg %u ms (%.1f checks per second)\n", c.name, (unsigned)avg, avg ? 1000.0f / avg : 0.0f);
    if (c.name[0] == 'b' || c.name[0] == 'A') stepTiming(c.name[0] == 'b' ? "baseline" : "all four");
  }
  applySettings(2, 100, 25, 100);            // back to the safe baseline
  startPn532();                              // clean re-start in case a setting upset the PN532
  Serial.println("=== experiment done: baseline restored. Paste everything above. ===\n");
  resetStats();
}

void handleCommand(String line) {
  line.trim();
  if (line.length() == 0) return;
  char c = line.charAt(0);
  int n = line.substring(1).toInt();
  switch (c) {
    case '?': showSettings(); break;
    case 's': printStats("now"); break;
    case 'a': runExperiment(); break;
    case 'x': resetStats(); Serial.println("statistics reset"); break;
    case 'r': retries = constrain(n, 0, 20); nfc.setPassiveActivationRetries((uint8_t)retries);
              Serial.printf("retries = %d\n", retries); resetStats(); break;
    case 't': readTimeoutMs = constrain(n, 10, 1000); Serial.printf("read timeout = %d ms\n", readTimeoutMs); resetStats(); break;
    case 'w': wireTimeoutMs = constrain(n, 5, 1000); Wire.setTimeOut(wireTimeoutMs);
              Serial.printf("I2C timeout = %d ms\n", wireTimeoutMs); resetStats(); break;
    case 'k': i2cKHz = (n >= 400) ? 400 : 100; Wire.setClock(i2cKHz * 1000UL);
              Serial.printf("I2C clock = %d kHz (if errors appear, go back to k 100)\n", i2cKHz); resetStats(); break;
    case 'g': {
      int step = constrain(n, 0, 7);
      uint32_t rf = nfc.readRegister(REG_RFCFG);
      uint8_t val = (uint8_t)((rf & 0x8F) | (step << 4));   // keep the other bits, replace bits 6..4
      nfc.writeRegister(REG_RFCFG, val);
      Serial.printf("receiver gain step = %d (%s dB), CIU_RFCfg now 0x%02X\n", readGainStep(), GAIN_DB[readGainStep()], val);
      resetStats(); break;
    }
    default: Serial.println("unknown command - type ? for help");
  }
}

void setup() {
  pinMode(PWRKEY, OUTPUT); digitalWrite(PWRKEY, LOW);   // never touch the SIM module from this program
  Serial.begin(115200);
  delay(1000);
  pinMode(LED_GREEN, OUTPUT); pinMode(LED_RED, OUTPUT); pinMode(LED_STATUS, OUTPUT);
  pinMode(BUZZER, OUTPUT); digitalWrite(BUZZER, HIGH);
  Serial.println("\n=== TapTrace 03n: NFC LAB ===");
  int why = (int)esp_reset_reason();
  const char* name = why == ESP_RST_POWERON ? "power-on/EN" : why == ESP_RST_BROWNOUT ? "BROWNOUT"
                   : why == ESP_RST_PANIC ? "CRASH" : (why == ESP_RST_TASK_WDT || why == ESP_RST_INT_WDT || why == ESP_RST_WDT) ? "WATCHDOG"
                   : why == ESP_RST_SW ? "software" : "other";
  Serial.printf("last restart: %s (code %d)\n", name, why);
  startPn532();
  showSettings();
  runExperiment();
  beep(80);
}

String cmd;
void loop() {
  while (Serial.available()) {
    char ch = (char)Serial.read();
    if (ch == '\n' || ch == '\r') { handleCommand(cmd); cmd = ""; }
    else cmd += ch;
  }

  uint8_t uid[7]; uint8_t len = 0;
  unsigned long t0 = millis();
  bool got = nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &len, readTimeoutMs);
  uint32_t ms = millis() - t0;
  polls++;
  if (present) pollsWhilePresent++;

  if (got) {
    String id = uidToHex(uid, len);
    absentPolls = 0;
    reads++; readSumMs += ms;
    if (present && id == presentUid) {
      hitsWhilePresent++;
    } else {
      present = true; presentUid = id; arrivedAt = millis();
      pollsWhilePresent = 1; hitsWhilePresent = 1;
      digitalWrite(LED_GREEN, HIGH);
      Serial.printf("[ARRIVE] %s  read in %u ms\n", id.c_str(), (unsigned)ms);
      beep(60);
    }
  } else {
    emptyPolls++; emptySumMs += ms;
    if (ms < emptyMinMs) emptyMinMs = ms;
    if (ms > emptyMaxMs) emptyMaxMs = ms;
    if (present && ++absentPolls >= ABSENT_POLLS) {
      unsigned long dwell = millis() - arrivedAt;
      uint32_t seenPolls = pollsWhilePresent - ABSENT_POLLS;   // polls before it left
      Serial.printf("[LEAVE]  %s  present %lu ms, seen in %u of %u polls (%u%% hit rate)\n",
                    presentUid.c_str(), dwell, (unsigned)hitsWhilePresent, (unsigned)seenPolls,
                    seenPolls ? (unsigned)(100 * hitsWhilePresent / seenPolls) : 0);
      present = false; presentUid = ""; digitalWrite(LED_GREEN, LOW);
    }
  }

  if (millis() - statsFrom >= 10000) { printStats("10s"); resetStats(); }
}

// TapTrace 07 - Reader core: NFC tap + GPS position + LEDs/buzzer + trip button.
// Hardware as built: PN532 on I2C (21/22, 4.7k pull-ups), GPS on UART2 (16/17, VCC 5V),
// green LED 26, red LED 27, white status LED 14, MH-FMD passive buzzer on GPIO4
// (low-level trigger, VCC 3.3V), trip button 13 to GND.
// Lights:  green = passenger boarded   red = refused, or tapped with no trip running
//          white: off = no trip, steady = trip active, short blink-off = location sent with a GPS fix
//          white flashing fast (2 per second) = trip running but no GPS fix
// Cards are accepted only while a trip is active (every boarding belongs to a trip).
// Output: one comma-separated line per event (the fields the MQTT message will carry later).
#include <Arduino.h>
#include <Wire.h>
#include <PN532_I2C.h>
#include <PN532.h>
#include <TinyGPSPlus.h>
#include <Ticker.h>     // built into the ESP32 core: runs a function on a timer, independent of loop()

const int SDA_PIN = 21, SCL_PIN = 22;
const int LED_GREEN = 26, LED_RED = 27, LED_STATUS = 14, BUZZER = 4, BUTTON = 13;
const int BUZZ_FREQ = 2700;   // loudest pitch for the buzzer (adjust if another sounds louder)
const unsigned long LOCATION_EVERY_MS = 5000;   // Chapter 3: position every 5 s during a trip
const unsigned long HEARTBEAT_MS = 200;         // white LED blink-off length

// Put the card UIDs you recorded in stage 2 here (capital letters, no spaces).
const char* ALLOWED[] = { "C137606A", "61F3FFB0" };
const int N_ALLOWED = sizeof(ALLOWED) / sizeof(ALLOWED[0]);

PN532_I2C pn532i2c(Wire);
PN532 nfc(pn532i2c);
TinyGPSPlus gps;
HardwareSerial GPS(2);

volatile bool tripActive = false;
bool lastBtn = HIGH;
unsigned long nextLocAt = 0, lastTapMs = 0;
volatile unsigned long whiteBackOnAt = 0;
volatile bool whiteBlinking = false;
volatile bool fixOk = false;   // updated by loop(), read by the LED timer
Ticker ledTicker;
int misses = 0;
String lastUid = "";

// ---------- buzzer (passive, low-level trigger) ----------
void beep(int n, int ms = 120) {
  for (int i = 0; i < n; i++) {
    tone(BUZZER, BUZZ_FREQ, ms);
    delay(ms + 10);
    noTone(BUZZER);
    digitalWrite(BUZZER, HIGH);   // idle HIGH = module transistor off
    delay(110);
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

// ---------- PN532 start-up with I2C bus recovery ----------
void recoverI2C() {
  Wire.end();
  pinMode(SDA_PIN, INPUT_PULLUP);
  pinMode(SCL_PIN, OUTPUT_OPEN_DRAIN);
  for (int i = 0; i < 9 && digitalRead(SDA_PIN) == LOW; i++) {
    digitalWrite(SCL_PIN, LOW);  delayMicroseconds(10);
    digitalWrite(SCL_PIN, HIGH); delayMicroseconds(10);
  }
  pinMode(SDA_PIN, OUTPUT_OPEN_DRAIN);
  digitalWrite(SDA_PIN, LOW);  delayMicroseconds(10);
  digitalWrite(SCL_PIN, HIGH); delayMicroseconds(10);
  digitalWrite(SDA_PIN, HIGH); delayMicroseconds(10);
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(100000);
  Wire.setTimeOut(25);
}

void startPn532() {
  int attempt = 0;
  while (true) {
    attempt++;
    recoverI2C();
    delay(50);
    if (nfc.getFirmwareVersion()) {
      nfc.setPassiveActivationRetries(0x02);
      nfc.SAMConfig();
      Serial.printf("PN532 ready (attempt %d)", attempt);
      Serial.println();
      return;
    }
    Serial.printf("PN532 not answering (attempt %d) - retrying", attempt);
    Serial.println();
    digitalWrite(LED_RED, HIGH); delay(250); digitalWrite(LED_RED, LOW);
    delay(250);
  }
}

// One line per event: EVENT,uid,allowed,lat,lng,sats,uptime_ms
void report(const char* event, const String& uid, bool allowed) {
  Serial.printf("%s,%s,%d,", event, uid.c_str(), allowed ? 1 : 0);
  if (gps.location.isValid())
    Serial.printf("%.6f,%.6f,%u,", gps.location.lat(), gps.location.lng(), (unsigned)gps.satellites.value());
  else
    Serial.print("NOFIX,NOFIX,0,");
  Serial.println(millis());
}

// White LED, driven every 20 ms by a timer so its timing does not depend on how long
// loop() takes (an NFC poll or a beep would otherwise distort the flashing):
//   off = no trip
//   steady + brief blink-off every 5 s = trip active, location sent with a fix
//   fast flashing (2 per second) = trip active but NO GPS fix -> driver should check
void updateWhite() {
  if (whiteBlinking && (long)(millis() - whiteBackOnAt) >= 0) whiteBlinking = false;
  bool white;
  if (!tripActive)  white = false;
  else if (!fixOk)  white = (millis() / 250) % 2 == 0;     // 250 ms on, 250 ms off
  else              white = !whiteBlinking;
  digitalWrite(LED_STATUS, white ? HIGH : LOW);
}

void setup() {
  Serial.begin(115200);
  delay(1000);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_STATUS, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  digitalWrite(BUZZER, HIGH);   // buzzer off
  pinMode(BUTTON, INPUT_PULLUP);

  GPS.setRxBufferSize(1024);
  GPS.begin(9600, SERIAL_8N1, 16, 17);

  Serial.println("=== TapTrace 07: reader core ===");
  startPn532();
  Serial.println("Press the button to start a trip, then tap cards to board. Taps with no trip are refused.");
  Serial.println("EVENT,uid,allowed,lat,lng,sats,uptime_ms");
  ledTicker.attach_ms(20, updateWhite);
  beep(1);
}

void loop() {
  feedGps();

  fixOk = gps.location.isValid() && gps.location.age() < 3000;   // the LED timer uses this

  // Button: start / end trip
  bool b = digitalRead(BUTTON);
  if (b != lastBtn) {
    delay(30);
    b = digitalRead(BUTTON);
    if (b != lastBtn) {
      lastBtn = b;
      if (b == LOW) {
        tripActive = !tripActive;
        report(tripActive ? "TRIP_START" : "TRIP_END", "", false);
        nextLocAt = millis() + LOCATION_EVERY_MS;   // first LOCATION 5 s after the start
        whiteBlinking = false;
        lastUid = "";                               // a new trip accepts any card again
        beep(tripActive ? 1 : 2);
      }
    }
  }

  // NFC: short window so the GPS keeps flowing
  uint8_t uid[7];
  uint8_t len = 0;
  if (nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &len, 100)) {
    misses = 0;
    String id = uidToHex(uid, len);
    if (id == lastUid && millis() - lastTapMs < 3000) {
      // same card still on the reader (or tapped again within 3 s): ignore
    } else if (!tripActive) {
      report("TAP_NO_TRIP", id, false);              // no trip running: refuse, no boarding recorded
      digitalWrite(LED_RED, HIGH);
      beep(1, 600);                                  // one LONG beep = "no trip"
      digitalWrite(LED_RED, LOW);
    } else {
      bool ok = isAllowed(id);
      report("BOARDING", id, ok);
      int led = ok ? LED_GREEN : LED_RED;
      digitalWrite(led, HIGH);
      beep(ok ? 1 : 2);
      delay(300);
      digitalWrite(led, LOW);
    }
    lastUid = id;
    lastTapMs = millis();
  } else if (++misses >= 200) {     // ~every 20 s with no card: PN532 health check
    misses = 0;
    if (!nfc.getFirmwareVersion()) {
      Serial.println("PN532 stopped answering - recovering");
      startPn532();
    }
  }

  feedGps();

  // During a trip, report position every 5 s on a fixed schedule (no drift)
  if (tripActive && (long)(millis() - nextLocAt) >= 0) {
    nextLocAt += LOCATION_EVERY_MS;
    if ((long)(millis() - nextLocAt) >= 0) nextLocAt = millis() + LOCATION_EVERY_MS;  // fell far behind
    report("LOCATION", "", false);
    if (gps.location.isValid() && gps.location.age() < 3000) {   // heartbeat only when a real position went out
      whiteBlinking = true;
      whiteBackOnAt = millis() + HEARTBEAT_MS;
    }
  }
}

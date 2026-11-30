// TapTrace 05f - GPS field test with lights + saved results.
// LIGHTS = what happened during THIS run (keep the power bank plugged in when you bring it inside):
// White: blinks N times every 5 s = MOST satellites seen so far (max 9).
// Green: steady = fix right now;  slow blink (1 s on / 1 s off) = had a fix earlier, lost it now.
// Red: one blink every 2 s = no data from the GPS module (check wires).
// SOUND only when there is a fix: first fix = 3 long beeps; then two quick beeps every 30 s
// while the fix holds. Silence = no fix (yet).
// Results of each run are saved in flash. After the test, plug into the laptop and open
// the monitor: the PREVIOUS run's summary is printed every 20 s. Read it within 5 minutes.
// The PN532 is not used (it stays idle). CPU at 80 MHz to reduce noise near the GPS antenna.
#include <Arduino.h>
#include <TinyGPSPlus.h>
#include <Ticker.h>
#include <Preferences.h>

const int LED_GREEN = 26, LED_RED = 27, LED_WHITE = 14, BUZZER = 4;
const int BUZZ_FREQ = 2700;

TinyGPSPlus gps;
TinyGPSCustom satsInView(gps, "GPGSV", 3);
HardwareSerial GPS(2);
Preferences prefs;
Ticker ledTicker;

volatile int inViewNow = 0, maxInViewV = 0;
volatile bool hadFix = false;
volatile bool fixNow = false, gpsSilent = true;
unsigned long lastSoundMs = 0, lastCharMs = 0, firstFixMs = 0, lastSaveMs = 0, lastPrintMs = 0, lastPrevMs = 0;
int maxInView = 0, maxUsed = 0;
float bestHdop = 99.9;
double fixLat = 0, fixLng = 0;

// previous run (read at boot)
bool prevValid = false;
unsigned long pDur = 0, pFirstFix = 0; int pMaxView = 0, pMaxUsed = 0; float pHdop = 99.9; double pLat = 0, pLng = 0;

void tick(int freq, int ms) { tone(BUZZER, freq, ms); delay(ms + 10); noTone(BUZZER); digitalWrite(BUZZER, HIGH); }

void soundReport(int view, bool fix) {
  if (fix) { tick(BUZZ_FREQ, 80); delay(120); tick(BUZZ_FREQ, 80); return; }
  if (view == 0) { tick(1000, 300); return; }
  int n = view > 9 ? 9 : view;
  for (int i = 0; i < n; i++) { tick(BUZZ_FREQ, 50); delay(250); }
}

void beep(int n) {
  for (int i = 0; i < n; i++) { tone(BUZZER, BUZZ_FREQ, 150); delay(160); noTone(BUZZER); digitalWrite(BUZZER, HIGH); delay(150); }
}

// LED pattern, every 20 ms, independent of loop()
void updateLeds() {
  unsigned long t = millis();
  // white: within each 5 s cycle, N blinks of 150 ms on / 250 ms off
  unsigned long ph = t % 5000;
  int n = maxInViewV > 9 ? 9 : maxInViewV;
  bool white = false;
  if (ph < (unsigned long)n * 400) white = (ph % 400) < 150;
  digitalWrite(LED_WHITE, white ? HIGH : LOW);
  bool green = fixNow || (hadFix && (t % 2000) < 1000);
  digitalWrite(LED_GREEN, green ? HIGH : LOW);
  digitalWrite(LED_RED, (gpsSilent && (t % 2000) < 150) ? HIGH : LOW);
}

void saveRun() {
  prefs.begin("gpsfield", false);
  prefs.putBool("valid", true);
  prefs.putULong("dur", millis() / 1000);
  prefs.putULong("ff", firstFixMs / 1000);
  prefs.putInt("mv", maxInView);
  prefs.putInt("mu", maxUsed);
  prefs.putFloat("hd", bestHdop);
  prefs.putDouble("lat", fixLat);
  prefs.putDouble("lng", fixLng);
  prefs.end();
}

void printPrev() {
  Serial.println("----- PREVIOUS RUN (the test you just did) -----");
  if (!prevValid) { Serial.println("no saved run yet"); return; }
  Serial.printf("ran for: %lu s (%.1f min)\n", pDur, pDur / 60.0);
  if (pFirstFix) Serial.printf("FIRST FIX after: %lu s (%.1f min)\n", pFirstFix, pFirstFix / 60.0);
  else           Serial.println("FIRST FIX: none");
  Serial.printf("most satellites in view: %d   most used in fix: %d   best HDOP: %.1f\n", pMaxView, pMaxUsed, pHdop);
  if (pFirstFix) Serial.printf("position: %.6f, %.6f\n", pLat, pLng);
  Serial.println("------------------------------------------------");
}

void setup() {
  setCpuFrequencyMhz(80);
  Serial.begin(115200);
  pinMode(LED_GREEN, OUTPUT); pinMode(LED_RED, OUTPUT); pinMode(LED_WHITE, OUTPUT);
  pinMode(BUZZER, OUTPUT); digitalWrite(BUZZER, HIGH);

  // read the previous run before this run overwrites it
  prefs.begin("gpsfield", true);
  prevValid = prefs.getBool("valid", false);
  pDur = prefs.getULong("dur", 0); pFirstFix = prefs.getULong("ff", 0);
  pMaxView = prefs.getInt("mv", 0); pMaxUsed = prefs.getInt("mu", 0); pHdop = prefs.getFloat("hd", 99.9);
  pLat = prefs.getDouble("lat", 0); pLng = prefs.getDouble("lng", 0);
  prefs.end();

  GPS.setRxBufferSize(1024);
  GPS.begin(9600, SERIAL_8N1, 16, 17);
  ledTicker.attach_ms(20, updateLeds);

  delay(500);
  Serial.println("=== TapTrace 05f: GPS field test ===");
  Serial.println("White blinks = satellites in view, green = fix, red blink = no GPS data.");
  printPrev();
  beep(1);
}

void loop() {
  while (GPS.available()) { gps.encode(GPS.read()); lastCharMs = millis(); }
  gpsSilent = (millis() - lastCharMs > 3000);

  int view = satsInView.isValid() ? atoi(satsInView.value()) : 0;
  inViewNow = view;
  if (view > maxInView) maxInView = view;
  maxInViewV = maxInView;

  bool fix = gps.location.isValid() && gps.location.age() < 3000;
  fixNow = fix;
  if (fix) {
    int used = gps.satellites.isValid() ? gps.satellites.value() : 0;
    if (used > maxUsed) maxUsed = used;
    float h = gps.hdop.isValid() ? gps.hdop.hdop() : 99.9;
    if (h < bestHdop) bestHdop = h;
    fixLat = gps.location.lat(); fixLng = gps.location.lng();
    hadFix = true;
    if (firstFixMs == 0) { firstFixMs = millis(); Serial.printf(">>> FIRST FIX after %lu s <<<\n", firstFixMs / 1000); for (int i = 0; i < 3; i++) { tick(BUZZ_FREQ, 500); delay(250); } saveRun(); lastSoundMs = millis(); }
  }

  // save this run every 30 s so the result survives unplugging. Periodic saves start only
  // after 5 min, so plugging into the laptop to READ the results doesn't overwrite them.
  if (millis() > 300000 && millis() - lastSaveMs > 30000) { lastSaveMs = millis(); saveRun(); }

  if (fix && millis() - lastSoundMs > 30000) { lastSoundMs = millis(); soundReport(view, fix); }

  if (millis() - lastPrintMs > 5000) {
    lastPrintMs = millis();
    Serial.printf("t=%4lus chars=%lu in_view=%d used=%d hdop=%.1f fix=%s",
      millis() / 1000, (unsigned long)gps.charsProcessed(), view,
      gps.satellites.isValid() ? gps.satellites.value() : 0,
      gps.hdop.isValid() ? gps.hdop.hdop() : 99.9, fix ? "YES" : "no");
    if (fix) Serial.printf(" %.6f,%.6f", fixLat, fixLng);
    Serial.println();
  }
  if (millis() - lastPrevMs > 20000) { lastPrevMs = millis(); printPrev(); }   // previous run, every 20 s
}

// TapTrace 05f - GPS field test with lights + saved results.
// LIGHTS = what happened during THIS run (keep the power bank plugged in when you bring it inside):
// White: blinks N times every 5 s = MOST satellites seen so far (max 9).
// Green: steady = fix right now;  slow blink (1 s on / 1 s off) = had a fix earlier, lost it now.
// Red: one blink every 2 s = no data from the GPS module (check wires).
// SOUND when there is a fix: first fix = 3 long beeps; then two quick beeps every 30 s
// while the fix holds. Silence = no fix (yet).
// POWER ALARMS (low-pitched, so they can't be confused with the fix beeps):
//   - GPS restarted (its start-up banner "u-blox" appeared mid-run) = RED on + one LONG low beep.
//     A restart throws away the search so far, which is why a dip can stop a fix ever coming.
//   - No data at all from the GPS for 3 s = 3 short low beeps (then the red blink every 2 s).
//   - The ESP32 itself restarted from a brownout = 3 long low beeps at start-up.
// Both counts are saved with the run and shown in PREVIOUS RUN.
// Results of each run are saved in flash. After the test, plug into the laptop and open
// the monitor: the PREVIOUS run's summary is printed every 20 s. Read it within 5 minutes.
// The PN532 is not used (it stays idle). CPU at 80 MHz to reduce noise near the GPS antenna.
#include <Arduino.h>
#include <TinyGPSPlus.h>
#include <Ticker.h>
#include <Preferences.h>
#include <esp_system.h>

const int LED_GREEN = 26, LED_RED = 27, LED_WHITE = 14, BUZZER = 4;
const int BUZZ_FREQ = 2700;
const int ALARM_FREQ = 1000;   // low pitch = power problem

TinyGPSPlus gps;
TinyGPSCustom satsInView(gps, "GPGSV", 3);
HardwareSerial GPS(2);
Preferences prefs;
Ticker ledTicker;

volatile int inViewNow = 0, maxInViewV = 0;
volatile bool hadFix = false;
volatile bool fixNow = false, gpsSilent = true;
volatile unsigned long redSolidUntil = 0;     // red stays on after a GPS restart alarm
unsigned long gpsRestarts = 0, dataLosses = 0, bootMs = 0;
bool wasSilent = false, gotAnyData = false;
char tail[7] = {0};                           // last 6 characters from the GPS, to spot "u-blox"
const char* resetText = "";
unsigned long lastSoundMs = 0, lastCharMs = 0, firstFixMs = 0, lastSaveMs = 0, lastPrintMs = 0, lastPrevMs = 0;
int maxInView = 0, maxUsed = 0;
float bestHdop = 99.9;
double fixLat = 0, fixLng = 0;

// previous run (read at boot)
bool prevValid = false;
unsigned long pDur = 0, pFirstFix = 0; int pMaxView = 0, pMaxUsed = 0; float pHdop = 99.9; double pLat = 0, pLng = 0;
unsigned long pRestarts = 0, pLosses = 0;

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
  bool red = (t < redSolidUntil) || (gpsSilent && (t % 2000) < 150);
  digitalWrite(LED_RED, red ? HIGH : LOW);
}

// Called for every character from the GPS. The module prints "u-blox ag ..." only when it starts,
// so seeing it after our own first seconds means its power dipped and it restarted.
void watchForRestart(char c) {
  memmove(tail, tail + 1, 5); tail[5] = c; tail[6] = 0;
  if (strcmp(tail, "u-blox") != 0) return;
  if (millis() - bootMs < 3000) return;        // the normal banner right after power-on
  gpsRestarts++;
  Serial.printf("[t=%lus] !!! GPS RESTARTED (#%lu) - its power dipped; the search starts again\n",
                millis() / 1000, gpsRestarts);
  redSolidUntil = millis() + 3000;
  tick(ALARM_FREQ, 800);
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
  prefs.putULong("rs", gpsRestarts);
  prefs.putULong("dl", dataLosses);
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
  Serial.printf("power: GPS restarts %lu | GPS data lost %lu  (0 and 0 = power was clean)\n", pRestarts, pLosses);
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
  pRestarts = prefs.getULong("rs", 0); pLosses = prefs.getULong("dl", 0);
  prefs.end();

  // Why did the ESP32 itself start? A brownout means the power bank / cable dipped.
  esp_reset_reason_t why = esp_reset_reason();
  resetText = why == ESP_RST_POWERON  ? "power on" :
              why == ESP_RST_BROWNOUT ? "BROWNOUT (power dip)" :
              why == ESP_RST_SW       ? "software restart" :
              why == ESP_RST_EXT      ? "reset button" :
              why == ESP_RST_PANIC    ? "crash" : "other";

  GPS.setRxBufferSize(1024);
  GPS.begin(9600, SERIAL_8N1, 16, 17);
  ledTicker.attach_ms(20, updateLeds);

  delay(500);
  bootMs = millis();
  Serial.println("=== TapTrace 05f: GPS field test ===");
  Serial.println("White blinks = satellites in view, green = fix, red blink = no GPS data.");
  Serial.println("Low LONG beep = GPS restarted (power dip). 3 low short beeps = GPS data lost.");
  Serial.printf("ESP32 started because: %s\n", resetText);
  printPrev();
  if (why == ESP_RST_BROWNOUT) {               // warn loudly: this run began after a power dip
    redSolidUntil = millis() + 4000;
    for (int i = 0; i < 3; i++) { tick(ALARM_FREQ, 600); delay(300); }
  } else {
    beep(1);
  }
}

void loop() {
  while (GPS.available()) {
    char c = GPS.read();
    gps.encode(c);
    watchForRestart(c);
    lastCharMs = millis();
    gotAnyData = true;
  }
  gpsSilent = (millis() - lastCharMs > 3000);

  // Alarm once each time the data stops (after it had been flowing).
  if (gotAnyData && gpsSilent && !wasSilent) {
    dataLosses++;
    Serial.printf("[t=%lus] !!! NO DATA from the GPS (#%lu) - power or the GPS TX -> G16 wire\n",
                  millis() / 1000, dataLosses);
    for (int i = 0; i < 3; i++) { tick(ALARM_FREQ, 150); delay(150); }
  }
  if (!gpsSilent && wasSilent && gotAnyData && dataLosses) Serial.printf("[t=%lus] GPS data back\n", millis() / 1000);
  wasSilent = gpsSilent;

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

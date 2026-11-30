// TapTrace 05q - GPS "quiet" test.
// The ESP32 goes straight into deep sleep so its radio/clock noise stops.
// The GPS stays powered from the 5V rail (V5 pin). Watch the GPS board's LED:
// blinking once per second = the GPS has a position fix.
// Before running: unplug the PN532's VCC wire. Press RST to wake the ESP32 again.
#include <Arduino.h>
#include "esp_sleep.h"

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("=== TapTrace 05q: GPS quiet test ===");
  Serial.println("ESP32 entering deep sleep now. Watch the GPS LED (1 blink/second = fix).");
  Serial.println("Press RST to wake. Then upload 05_gps_fix to read the position.");
  Serial.flush();
  delay(100);
  esp_deep_sleep_start();   // no wake-up source set: sleeps until RST
}

void loop() {}

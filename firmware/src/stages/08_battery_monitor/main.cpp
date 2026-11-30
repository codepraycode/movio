#include <Arduino.h>
// TapTrace 08 - Battery monitor. Divider: battery+ -> 100k -> GPIO34 -> 33k -> GND.
const int BAT_PIN = 34;
const float DIVIDER = (100.0 + 33.0) / 33.0;   // = 4.03
float CAL = 1.00;   // after testing: CAL = (multimeter volts) / (volts this sketch prints)

void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("=== TapTrace 08: battery monitor ===");
}

void loop() {
  unsigned long mv = 0;
  for (int i = 0; i < 32; i++) mv += analogReadMilliVolts(BAT_PIN);
  mv /= 32;
  float vbat = mv / 1000.0 * DIVIDER * CAL;
  int pct = constrain((int)((vbat - 6.4) / (8.4 - 6.4) * 100.0), 0, 100);
  Serial.printf("pin %lu mV  ->  battery %.2f V  (about %d percent)", mv, vbat, pct);
  Serial.println();
  if (vbat < 6.6) Serial.println("LOW BATTERY - stop and recharge (each cell is near 3.3 V)");
  delay(2000);
}

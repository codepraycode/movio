#include <Arduino.h>
// TapTrace 02 - I2C scanner. Expect the PN532 at address 0x24.
#include <Wire.h>

void setup() {
  Serial.begin(115200);
  delay(1000);
  Wire.begin(21, 22);        // SDA = 21, SCL = 22
  Wire.setClock(100000);     // 100 kHz
  Serial.println("=== TapTrace 02: I2C scan (SDA=21, SCL=22) ===");
}

void loop() {
  int found = 0;
  for (uint8_t addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      Serial.printf("Device found at 0x%02X", addr);
      if (addr == 0x24) Serial.print("  <- this is the PN532");
      Serial.println();
      found++;
    }
  }
  if (found == 0) Serial.println("Nothing found. Unplug USB, then check S1=ON S2=OFF, SDA/SCL not swapped, 3V3 and GND.");
  Serial.println("---");
  delay(3000);
}

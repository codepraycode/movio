#include <Arduino.h>
// TapTrace 04 - GPS raw output. Prints everything the NEO-6M sends. No library needed.
HardwareSerial GPS(2);
unsigned long bytes = 0, lastReport = 0;

void setup() {
  Serial.begin(115200);
  delay(1000);
  GPS.setRxBufferSize(1024);
  GPS.begin(9600, SERIAL_8N1, 16, 17);   // ESP32 RX=16 (from GPS TX), TX=17 (to GPS RX)
  Serial.println("=== TapTrace 04: GPS raw output ===");
}

void loop() {
  while (GPS.available()) {
    Serial.write(GPS.read());
    bytes++;
  }
  if (millis() - lastReport > 5000) {
    lastReport = millis();
    Serial.println();
    Serial.printf("[%lu bytes received so far]", bytes);
    Serial.println();
    if (bytes == 0) Serial.println("[NOTHING from GPS: check GPS TX -> GPIO16, VCC and GND]");
  }
}

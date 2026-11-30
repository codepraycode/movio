#include <Arduino.h>
// TapTrace 05 - GPS fix test with TinyGPSPlus. Take it outside for a fix.
#include <TinyGPSPlus.h>

TinyGPSPlus gps;
TinyGPSCustom satsInView(gps, "GPGSV", 3); // satellites in view, from the $GPGSV message
HardwareSerial GPS(2);
unsigned long firstFixMs = 0, lastPrint = 0;

void setup() {
  Serial.begin(115200);
  delay(1000);
  GPS.setRxBufferSize(1024);
  GPS.begin(9600, SERIAL_8N1, 16, 17);
  Serial.println("=== TapTrace 05: GPS fix test ===");
}

void loop() {
  while (GPS.available()) gps.encode(GPS.read());

  if (gps.location.isValid() && firstFixMs == 0) {
    firstFixMs = millis();
    Serial.printf(">>> FIRST FIX after %lu seconds", firstFixMs / 1000);
    Serial.println();
  }

  if (millis() - lastPrint >= 2000) {
    lastPrint = millis();
    unsigned sats = gps.satellites.isValid() ? gps.satellites.value() : 0;
    double hdop = gps.hdop.isValid() ? gps.hdop.hdop() : 99.9;
    Serial.printf("t=%4lus  in_view=%s  used=%2u  hdop=%5.1f  ", millis() / 1000, satsInView.isValid() ? satsInView.value() : "0", sats, hdop);
    if (gps.location.isValid())
      Serial.printf("lat=%.6f lng=%.6f", gps.location.lat(), gps.location.lng());
    else
      Serial.print("no fix yet");
    Serial.printf("  chars=%lu  bad_checksums=%lu", (unsigned long)gps.charsProcessed(), (unsigned long)gps.failedChecksum());
    Serial.println();
    if (millis() > 10000 && gps.charsProcessed() < 10) Serial.println("NO DATA from GPS - unplug and recheck the GPS wiring.");
  }
}

#include <Arduino.h>
// TapTrace 01 - Board check. Run with NOTHING connected except the USB cable.
#include "esp_system.h"
const int ONBOARD_LED = 2;   // blue LED on most 38-pin DevKits

const char* resetReason() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON:  return "power-on (normal)";
    case ESP_RST_SW:       return "software restart";
    case ESP_RST_PANIC:    return "crash (panic)";
    case ESP_RST_BROWNOUT: return "BROWNOUT - power supply too weak";
    case ESP_RST_EXT:      return "EN/reset button";
    default:               return "other / watchdog";
  }
}

void setup() {
  Serial.begin(115200);
  delay(1000);
  pinMode(ONBOARD_LED, OUTPUT);
  Serial.println();
  Serial.println("=== TapTrace 01: board check ===");
  Serial.printf("Reset reason : %s", resetReason()); Serial.println();
  Serial.printf("Chip         : %s rev %d, %d cores @ %d MHz", ESP.getChipModel(), ESP.getChipRevision(), ESP.getChipCores(), ESP.getCpuFreqMHz()); Serial.println();
  Serial.printf("Flash        : %lu bytes", (unsigned long)ESP.getFlashChipSize()); Serial.println();
  Serial.println("Now read the label on the metal shield: WROOM-32 = OK for GPS on 16/17. WROVER = tell Claude.");
}

void loop() {
  digitalWrite(ONBOARD_LED, HIGH); delay(500);
  digitalWrite(ONBOARD_LED, LOW);  delay(500);
  Serial.printf("alive, uptime %lu s", millis() / 1000); Serial.println();
}

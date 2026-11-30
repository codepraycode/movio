#include <Arduino.h>
// TapTrace 09 - SIM7070 AT-command bridge.
// Serial Monitor: 115200 baud, line ending "Both NL & CR".
HardwareSerial MODEM(1);
const int MODEM_RX = 32;      // ESP32 receives on 32 (from SIM TXD)
const int MODEM_TX = 33;      // ESP32 sends on 33 (to SIM RXD)
const int PWRKEY_CTRL = 25;   // to 2N2222 base through 1k. HIGH = PWRKEY pulled low.

void pulsePwrkey() {
  Serial.println("[pulsing PWRKEY for 1.5 s - modem toggles on/off]");
  digitalWrite(PWRKEY_CTRL, HIGH);
  delay(1500);
  digitalWrite(PWRKEY_CTRL, LOW);
}

void setup() {
  Serial.begin(115200);
  delay(1000);
  pinMode(PWRKEY_CTRL, OUTPUT);
  digitalWrite(PWRKEY_CTRL, LOW);
  MODEM.begin(115200, SERIAL_8N1, MODEM_RX, MODEM_TX);
  Serial.println("=== TapTrace 09: SIM7070 AT bridge ===");
  Serial.println("Type ~ and press Send to pulse PWRKEY. Then type AT commands.");
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '~') pulsePwrkey();
    else MODEM.write(c);
  }
  while (MODEM.available()) Serial.write(MODEM.read());
}

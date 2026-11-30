#include <Arduino.h>
// TapTrace 06 - LEDs, buzzer and button test.
const int LED_GREEN = 26, LED_RED = 27, LED_STATUS = 14, BUZZER = 4, BUTTON = 13;
const bool BUZZER_ACTIVE_LOW = true;    // MH-FMD module: low-level trigger, passive buzzer

void buzzer(bool on) { digitalWrite(BUZZER, (on != BUZZER_ACTIVE_LOW) ? HIGH : LOW); }
void flash(int pin, const char* name) { digitalWrite(pin, HIGH); delay(500); digitalWrite(pin, LOW); Serial.printf("%s flashed", name); Serial.println(); }

bool lastBtn = HIGH;

void setup() {
  Serial.begin(115200);
  delay(1000);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_STATUS, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  buzzer(false);
  Serial.println("=== TapTrace 06: outputs test ===");
  Serial.println("Type g (green), r (red), s (status), b (beep) or a (all) and press Send. Press the button any time.");
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    if (c == 'g' || c == 'a') flash(LED_GREEN, "green LED");
    if (c == 'r' || c == 'a') flash(LED_RED, "red LED");
    if (c == 's' || c == 'a') flash(LED_STATUS, "status LED");
    if (c == 'b' || c == 'a') { tone(BUZZER, 2700, 200); delay(220); noTone(BUZZER); digitalWrite(BUZZER, HIGH); Serial.println("beeped (tone 2.7 kHz)"); }
  }
  bool b = digitalRead(BUTTON);
  if (b != lastBtn) {
    delay(30);                       // debounce
    b = digitalRead(BUTTON);
    if (b != lastBtn) {
      lastBtn = b;
      Serial.println(b == LOW ? "button PRESSED" : "button released");
    }
  }
}

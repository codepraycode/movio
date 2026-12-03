// TapTrace 04w - GPS power "wiggle test".
// Watches the NEO-6M and SOUNDS when its power is unreliable, so you can find a bad contact
// by gently wiggling wires with a plastic stick while you listen:
//   - The GPS restarted (its start-up banner "u-blox ag" appeared): RED + one LONG beep.
//   - No data at all from the GPS for 2 s (power or data wire lost): RED blinking + 3 short beeps.
//   - Healthy: a short GREEN blink once per second (one per normal position report). Silence.
// The serial monitor prints each event with the time, and a summary every 10 s.
// The first banner right after power-on is normal and is not counted.
#include <Arduino.h>

HardwareSerial GPS(2);
const int LED_GREEN = 26, LED_RED = 27, BUZZER = 4;
const int BUZZ_FREQ = 2700;

String line;                       // the NMEA sentence being received
unsigned long lastByteMs = 0, lastSummaryMs = 0, greenOffAt = 0, bootMs = 0;
unsigned long restarts = 0, reports = 0, dataLosses = 0;
int satsInView = 0;
bool dataLost = false;

// Blocking beep: fine here, the GPS keeps filling the 1 KB receive buffer meanwhile.
void beep(int ms) { tone(BUZZER, BUZZ_FREQ, ms); delay(ms + 10); noTone(BUZZER); digitalWrite(BUZZER, HIGH); }

void onSentence(const String& s) {
  if (s.indexOf("u-blox ag") >= 0) {               // the GPS just (re)started
    if (millis() - bootMs < 3000) return;           // its normal banner at power-on
    restarts++;
    Serial.printf("[%6.1f s] !!! GPS RESTARTED (#%lu) - power dipped. What did you just touch?\n",
                  millis() / 1000.0, restarts);
    digitalWrite(LED_RED, HIGH);
    beep(600);
    digitalWrite(LED_RED, LOW);
  } else if (s.startsWith("$GPRMC")) {             // one normal report per second
    reports++;
    digitalWrite(LED_GREEN, HIGH);
    greenOffAt = millis() + 60;
  } else if (s.startsWith("$GPGSV")) {             // $GPGSV,<lines>,<n>,<sats in view>,...
    int a = s.indexOf(','), b = s.indexOf(',', a + 1), c = s.indexOf(',', b + 1), d = s.indexOf(',', c + 1);
    if (c > 0 && d > c) satsInView = s.substring(c + 1, d).toInt();
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_GREEN, OUTPUT); pinMode(LED_RED, OUTPUT);
  pinMode(BUZZER, OUTPUT); digitalWrite(BUZZER, HIGH);   // buzzer module is silent when HIGH
  GPS.setRxBufferSize(1024);
  GPS.begin(9600, SERIAL_8N1, 16, 17);
  delay(500);
  bootMs = lastByteMs = lastSummaryMs = millis();
  Serial.println("=== TapTrace 04w: GPS wiggle test ===");
  Serial.println("Wiggle one wire at a time. LONG beep = GPS restarted. 3 beeps = GPS data lost. Green blink = healthy.");
  beep(80);
}

void loop() {
  while (GPS.available()) {
    char c = GPS.read();
    lastByteMs = millis();
    if (c == '\n') { onSentence(line); line = ""; }
    else if (c != '\r' && line.length() < 120) line += c;
  }

  if (!dataLost && millis() - lastByteMs > 2000) {   // nothing at all for 2 s
    dataLost = true;
    dataLosses++;
    Serial.printf("[%6.1f s] !!! NO DATA from the GPS (#%lu) - power or the GPS TX -> G16 wire\n",
                  millis() / 1000.0, dataLosses);
    for (int i = 0; i < 3; i++) { digitalWrite(LED_RED, HIGH); beep(120); digitalWrite(LED_RED, LOW); delay(120); }
  }
  if (dataLost && millis() - lastByteMs < 100) {
    dataLost = false;
    Serial.printf("[%6.1f s] data back\n", millis() / 1000.0);
  }
  if (dataLost) digitalWrite(LED_RED, (millis() / 250) % 2);   // keep blinking red while lost

  if (greenOffAt && millis() > greenOffAt) { digitalWrite(LED_GREEN, LOW); greenOffAt = 0; }

  if (millis() - lastSummaryMs >= 10000) {
    lastSummaryMs = millis();
    Serial.printf("[%6.1f s] totals so far: restarts %lu | data lost %lu | reports %lu | satellites in view %d\n",
                  millis() / 1000.0, restarts, dataLosses, reports, satsInView);
  }
}

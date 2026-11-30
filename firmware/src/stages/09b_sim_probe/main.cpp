// TapTrace 09b - SIM7070 UART probe + bridge.
// Normal use: type AT commands as in 09. Bytes from the module that are not printable
// are shown as [XX] hex, so we can see if ANYTHING arrives on G32.
// Special commands (type the symbol ALONE at the start of a line, press Enter):
//   ?  probe: tries 5 baud rates x signal inversion, sends AT each time, reports any reply
//   !  toggle TX inversion        #  next baud rate        ~  pulse PWRKEY (needs the 6B transistor)
#include <Arduino.h>
#include "driver/uart.h"

HardwareSerial MODEM(1);
const int MODEM_RX = 32, MODEM_TX = 33, PWRKEY_CTRL = 25;
const long BAUDS[] = {115200, 9600, 57600, 38400, 19200};
const int NB = 5;
int baudIdx = 1;          // start at 9600 (the module is set to AT+IPR=9600)
bool lineStart = true;    // special commands only count at the start of a line
bool txInv = false, rxInv = false;

void applyInv() {
  uint32_t m = UART_SIGNAL_INV_DISABLE;
  if (txInv) m |= UART_SIGNAL_TXD_INV;
  if (rxInv) m |= UART_SIGNAL_RXD_INV;
  uart_set_line_inverse(UART_NUM_1, m);
}

void openModem() {
  MODEM.end(); delay(20);
  MODEM.begin(BAUDS[baudIdx], SERIAL_8N1, MODEM_RX, MODEM_TX);
  applyInv();
  delay(20);
  while (MODEM.available()) MODEM.read();
}

void status() {
  Serial.printf("[modem link: %ld baud, TX %s, RX %s]\n", BAUDS[baudIdx],
                txInv ? "INVERTED" : "normal", rxInv ? "INVERTED" : "normal");
}

// collect for ms, return count; fills hex and text
int collect(unsigned long ms, String &hex, String &txt) {
  unsigned long t0 = millis(); int n = 0;
  while (millis() - t0 < ms) {
    while (MODEM.available()) {
      int c = MODEM.read(); n++;
      if (n <= 24) { char h[4]; sprintf(h, "%02X ", c); hex += h; txt += (c >= 32 && c < 127) ? (char)c : '.'; }
    }
  }
  return n;
}

void probe() {
  Serial.println("=== PROBE: sending AT at each setting, 3x each ===");
  int savedB = baudIdx; bool sT = txInv, sR = rxInv;
  for (int ti = 0; ti < 2; ti++) for (int ri = 0; ri < 2; ri++) for (int b = 0; b < NB; b++) {
    txInv = ti; rxInv = ri; baudIdx = b; openModem();
    for (int k = 0; k < 3; k++) { MODEM.print("AT\r\n"); delay(150); }
    String hex, txt; int n = collect(500, hex, txt);
    Serial.printf("%6ld baud  TX %-4s RX %-4s : %3d bytes", BAUDS[b], ti ? "inv" : "norm", ri ? "inv" : "norm", n);
    if (n) Serial.printf("  %s | %s", hex.c_str(), txt.c_str());
    Serial.println(txt.indexOf("OK") >= 0 ? "   <<< OK FOUND" : "");
  }
  baudIdx = savedB; txInv = sT; rxInv = sR; openModem();
  Serial.println("=== probe done ===");
  status();
}

void pulsePwrkey() {
  Serial.println("[pulsing PWRKEY 1.5 s]");
  digitalWrite(PWRKEY_CTRL, HIGH); delay(1500); digitalWrite(PWRKEY_CTRL, LOW);
}

void setup() {
  Serial.begin(115200);
  delay(800);
  pinMode(PWRKEY_CTRL, OUTPUT); digitalWrite(PWRKEY_CTRL, LOW);
  openModem();
  Serial.println("=== TapTrace 09b: SIM7070 probe + bridge ===");
  Serial.println("Type AT commands, or: ?  probe   !  toggle TX invert   #  next baud");
  status();
}

void loop() {
  if (Serial.available()) {
    int c = Serial.peek();
    if (lineStart && (c == '?' || c == '!' || c == '#' || c == '~')) {
      Serial.read();
      delay(30); while (Serial.available()) Serial.read();   // drop the rest of the line
      if (c == '?') probe();
      if (c == '!') { txInv = !txInv; openModem(); status(); }
      if (c == '#') { baudIdx = (baudIdx + 1) % NB; openModem(); status(); }
      if (c == '~') pulsePwrkey();
    } else {
      int ch = Serial.read();
      MODEM.write(ch);
      lineStart = (ch == '\n' || ch == '\r');
    }
  }
  while (MODEM.available()) {
    int c = MODEM.read();
    if (c == '\r' || c == '\n' || (c >= 32 && c < 127)) Serial.write(c);
    else Serial.printf("[%02X]", c);
  }
}

// TapTrace 03 - PN532 card reader over I2C, with bus recovery and auto-restart.
#include <Arduino.h>
#include <Wire.h>
#include <PN532_I2C.h>
#include <PN532.h>

const int SDA_PIN = 21, SCL_PIN = 22;
PN532_I2C pn532i2c(Wire);
PN532 nfc(pn532i2c);

unsigned long taps = 0, lastSeen = 0;
String lastUid = "";
int misses = 0;

String uidToHex(const uint8_t *uid, uint8_t len)
{
  String s;
  for (uint8_t i = 0; i < len; i++)
  {
    if (uid[i] < 0x10)
      s += "0";
    s += String(uid[i], HEX);
  }
  s.toUpperCase();
  return s;
}

// Standard I2C bus recovery: if the PN532 was left mid-byte (holding SDA low),
// clock SCL up to 9 times until it lets go, then send a STOP condition.
void recoverI2C()
{
  Wire.end();
  pinMode(SDA_PIN, INPUT_PULLUP);
  pinMode(SCL_PIN, OUTPUT_OPEN_DRAIN);
  for (int i = 0; i < 9 && digitalRead(SDA_PIN) == LOW; i++)
  {
    digitalWrite(SCL_PIN, LOW);
    delayMicroseconds(10);
    digitalWrite(SCL_PIN, HIGH);
    delayMicroseconds(10);
  }
  pinMode(SDA_PIN, OUTPUT_OPEN_DRAIN); // STOP: SDA low -> high while SCL high
  digitalWrite(SDA_PIN, LOW);
  delayMicroseconds(10);
  digitalWrite(SCL_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(SDA_PIN, HIGH);
  delayMicroseconds(10);
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setTimeOut(25); // don't wait ~1 s on each "still busy" reply; ask again after 25 ms
  Wire.setClock(100000);
}

void startPn532()
{
  int attempt = 0;
  while (true)
  {
    attempt++;
    recoverI2C();
    delay(50);
    uint32_t ver = nfc.getFirmwareVersion();
    if (ver)
    {
      Serial.printf("Found PN5%02X, firmware %d.%d (attempt %d)", (int)((ver >> 24) & 0xFF),
                    (int)((ver >> 16) & 0xFF), (int)((ver >> 8) & 0xFF), attempt);
      Serial.println();
      nfc.setPassiveActivationRetries(0x02);
      nfc.SAMConfig();
      Serial.println("Ready. Tap a card.");
      return;
    }
    Serial.printf("PN532 not answering (attempt %d) - recovering bus and retrying", attempt);
    Serial.println();
    delay(500);
  }
}

void setup()
{
  Serial.begin(115200);
  delay(1000);
  Serial.println("=== TapTrace 03: PN532 card reader (I2C + bus recovery) ===");
  startPn532();
}

void loop()
{
  uint8_t uid[7];
  uint8_t len = 0;
  unsigned long t0 = millis();
  if (nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &len, 100))
  {
    misses = 0;
    String id = uidToHex(uid, len);
    if (id == lastUid && millis() - lastSeen < 800)
    {
      lastSeen = millis();
      return;
    }
    lastUid = id;
    lastSeen = millis();
    taps++;
    const char *kind = (len == 4) ? "4-byte UID, MIFARE Classic type" : (len == 7) ? "7-byte UID, Ultralight/NTAG type"
                                                                                   : "other";
    Serial.printf("#%lu  UID %s  (%s)  read cycle %lu ms", taps, id.c_str(), kind, millis() - t0);
    Serial.println();
    return;
  }
  if (++misses >= 200)
  { // about every 20 s with no card: health check
    misses = 0;
    if (!nfc.getFirmwareVersion())
    {
      Serial.println("PN532 stopped answering - recovering");
      startPn532();
    }
  }
}
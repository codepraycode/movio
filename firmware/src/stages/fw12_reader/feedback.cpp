#include "feedback.h"
#include "shared.h"
#include "registration.h"
#include "maintenance.h"
#include "nfc.h"
#include <Ticker.h>

// ---------- buzzer: sound patterns played by a timer, so the card reader never waits ----------
// The MH-FMD module sounds when its input is driven at 2.7 kHz and is silent when held HIGH.
// We use the ESP32's PWM (LEDC): 50 % duty = tone, 100 % duty (steady HIGH) = silent.
// A pattern is a list of durations in ms: on, off, on, off, ...  A 5 ms timer steps through it.
static const int BUZZ_CH = 2; // LEDC channel for the buzzer
static const int BUZZ_FREQ = 2700;
static const int ALARM_FREQ = 1000; // low pitch = power / wiring problem (05f_gps_field)

static const uint16_t PAT_QUEUED[] = {70, 50, 70};
static const uint16_t PAT_PROBLEM[] = {700};
static const uint16_t PAT_START[] = {120};
static const uint16_t PAT_END[] = {120, 100, 120, 100, 120};
static const uint16_t PAT_BLIP[] = {60};
static const uint16_t PAT_FIX1[] = {500, 250, 500, 250, 500}; // same as 05f_gps_field
static const uint16_t PAT_FIXHOLD[] = {80, 120, 80};          // same as 05f_gps_field
static const uint16_t PAT_ALARM[] = {800};                    // same as 05f_gps_field (GPS restarted)
static const uint16_t PAT_ALARM3[] = {150, 160, 150, 160, 150}; // same as 05f_gps_field (data lost)

struct Pattern
{
    const uint16_t *steps;
    int len;
    int freq;
};
#define PATTERN(p) {p, sizeof(p) / sizeof(p[0]), BUZZ_FREQ}
#define ALARM(p) {p, sizeof(p) / sizeof(p[0]), ALARM_FREQ}
// Same order as the Sound list in feedback.h
static const Pattern PATTERNS[] = {PATTERN(PAT_QUEUED), PATTERN(PAT_PROBLEM), PATTERN(PAT_START), PATTERN(PAT_END),
                                   PATTERN(PAT_BLIP), PATTERN(PAT_FIX1), PATTERN(PAT_FIXHOLD),
                                   ALARM(PAT_ALARM), ALARM(PAT_ALARM3)};
static volatile LedMode ledMode = LEDS_NORMAL;

static Ticker soundTicker, ledTicker, tapLedOff;
static const uint16_t *volatile soundPat = nullptr;
static volatile int soundLen = 0, soundIdx = 0;
static volatile unsigned long soundNextAt = 0;

static void buzzerOn(bool on) { ledcWrite(BUZZ_CH, on ? 128 : 255); } // 255 = full duty = steady HIGH

static void soundTick()
{ // runs every 5 ms on the timer
    if (soundLen == 0 || (long)(millis() - soundNextAt) < 0)
        return;
    int next = soundIdx + 1;
    if (next >= soundLen)
    {
        buzzerOn(false);
        soundLen = 0;
        return;
    }
    soundIdx = next;
    buzzerOn(next % 2 == 0); // even positions are "on", odd are "off"
    soundNextAt = millis() + soundPat[next];
}

void play(Sound s)
{
    const Pattern &p = PATTERNS[s];
    soundLen = 0; // stop whatever was playing
    ledcChangeFrequency(BUZZ_CH, p.freq, 8); // the pitch of this sound (alarms are low)
    soundPat = p.steps;
    soundIdx = 0;
    soundNextAt = millis() + p.steps[0];
    buzzerOn(true);
    soundLen = p.len;
}

static void tapLedsOff()
{
    digitalWrite(LED_GREEN, LOW);
    digitalWrite(LED_RED, LOW);
}

void showTap(bool queued)
{
    tapLedsOff();
    if (queued)
    {
        digitalWrite(LED_GREEN, HIGH);
        play(SND_QUEUED);
    }
    else
    {
        digitalWrite(LED_RED, HIGH);
        play(SND_PROBLEM);
    }
    tapLedOff.once_ms(400, tapLedsOff); // lights go off on a timer, no waiting
}

void showCard()
{
    tapLedsOff();
    digitalWrite(LED_GREEN, HIGH);
    play(SND_BLIP);
    tapLedOff.once_ms(200, tapLedsOff);
}

void setLedMode(LedMode m)
{
    ledMode = m;
    tapLedsOff();
    digitalWrite(LED_STATUS, LOW);
}

static volatile unsigned long redFlashUntil = 0;
void redFlash(unsigned ms) { redFlashUntil = millis() + ms; }

// GPS check lights, as in 05f_gps_field: white blinks N times every 5 s = most satellites seen
// (max 9); green steady = fix now, slow blink = had a fix and lost it; red blink every 2 s = no data
// from the GPS module; red on for 3 s = the GPS restarted (as 05f_gps_field).
static void gpsCheckLeds()
{
    unsigned long t = millis();
    unsigned long ph = t % 5000;
    int n = gpsMaxInView > 9 ? 9 : gpsMaxInView;
    digitalWrite(LED_STATUS, (ph < (unsigned long)n * 400 && (ph % 400) < 150) ? HIGH : LOW);
    digitalWrite(LED_GREEN, (gpsFixNow || (gpsHadFix && (t % 2000) < 1000)) ? HIGH : LOW);
    bool red = (long)(t - redFlashUntil) < 0 || (gpsNoData && (t % 2000) < 150);
    digitalWrite(LED_RED, red ? HIGH : LOW);
}

// LEDs every 20 ms on a timer. White LED (driver), independent of loop() (loop-driven flashing aliased):
// off = no trip; fast flash = trip but no GPS fix; steady with a short blink-off = a LOCATION with a
// fix was SENT; steady, no blinks = trip running but nothing getting through.
// Out of service (waiting / removed): two short blinks every 2 s.
static void updateLeds()
{
    switch (ledMode)
    {
    case LEDS_GPS:
        gpsCheckLeds();
        return;
    case LEDS_NFC: // green on while a card is in range; red on for a while = the PN532 was restarted
        digitalWrite(LED_GREEN, nfcCardsPresent() > 0 ? HIGH : LOW);
        digitalWrite(LED_RED, (long)(millis() - redFlashUntil) < 0 ? HIGH : LOW);
        return;
    case LEDS_TEST:
        return;
    case LEDS_ENROL:
        digitalWrite(LED_STATUS, HIGH);
        return;
    default:
        break;
    }
    if (whiteBlinking && (long)(millis() - whiteBackOnAt) >= 0)
        whiteBlinking = false;
    bool white;
    if (!inService())
    {
        unsigned long t = millis() % 2000;
        white = t < 100 || (t >= 250 && t < 350);
    }
    else if (!tripActive)
        white = false;
    else if (!fixOk)
        white = (millis() / 250) % 2 == 0;
    else
        white = !whiteBlinking;
    digitalWrite(LED_STATUS, white ? HIGH : LOW);
}

void feedbackBegin()
{
    pinMode(LED_GREEN, OUTPUT);
    pinMode(LED_RED, OUTPUT);
    pinMode(LED_STATUS, OUTPUT);
    pinMode(BUZZER, OUTPUT);
    digitalWrite(BUZZER, HIGH);       // silent until PWM takes over
    ledcSetup(BUZZ_CH, BUZZ_FREQ, 8); // 2.7 kHz, 8-bit duty
    ledcAttachPin(BUZZER, BUZZ_CH);
    buzzerOn(false);
    soundTicker.attach_ms(5, soundTick);
}

void startStatusLed() { ledTicker.attach_ms(20, updateLeds); }

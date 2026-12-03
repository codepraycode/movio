// Buzzer sounds and LEDs. Everything here returns at once: sounds are stepped by a 5 ms timer and
// lights go off on a timer, so the card reader never waits for feedback.
#pragma once

enum Sound
{
    SND_QUEUED,  // fast double beep: the card is in the send queue
    SND_PROBLEM, // long beep: could not queue it
    SND_START,   // one beep: trip started / reader ready
    SND_END,     // three beeps: trip ended
    SND_BLIP,    // one short beep: a card arrived (NFC check, card reading)
    SND_FIX1,    // three long beeps: GPS check got its first fix
    SND_FIXHOLD, // two quick beeps: GPS check, fix still holding (every 30 s)
    // LOW pitch (1 kHz) = a power or wiring problem, as in 05f_gps_field: never confused with the
    // ordinary 2.7 kHz sounds above.
    SND_ALARM,  // one long low beep: a part restarted (GPS, PN532, modem)
    SND_ALARM3, // three short low beeps: no data from the GPS
};

// What the LEDs show. NORMAL is everyday use; the others belong to a remote check.
enum LedMode
{
    LEDS_NORMAL, // white = trip state, green/red = tap result
    LEDS_GPS,    // as the 05f field test: white N blinks = most satellites seen, green = fix, red blink = no GPS data
    LEDS_NFC,    // green on while a card is in range (find the sweet spot), white off
    LEDS_TEST,   // the test drives the LEDs itself
    LEDS_ENROL,  // card reading: white steady, green blink per card
};

void feedbackBegin();      // pins, buzzer PWM, sound timer
void startStatusLed();     // white LED timer (20 ms); call once the reader is ready
void play(Sound s);        // start a sound and return
void showTap(bool queued); // green + double beep, or red + long beep; lights off after 400 ms
void showCard();           // card reading: short beep + green blink
void setLedMode(LedMode m);
void redFlash(unsigned ms); // GPS / NFC check: red on for a while (a part restarted, see watch.h)

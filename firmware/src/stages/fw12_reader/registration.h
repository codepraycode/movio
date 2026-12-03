// What the backend says about this unit (the retained `config` message, CLAUDE.md §9.2), kept in
// flash so the unit starts in the right state even with no network.
//   registered  works as usual; `ready` says whether trips may start (vehicle + driver assigned)
//   waiting     not set up yet on the dashboard  } "out of service": taps and the trip button give
//   removed     taken out of service by an admin } red + long beep and nothing is sent
// A unit that has never received a config is `waiting`.
#pragma once
#include <Arduino.h>

enum RegState : uint8_t
{
    REG_WAITING = 0,
    REG_REGISTERED = 1,
    REG_REMOVED = 2,
};

extern volatile RegState regState;
extern volatile bool unitReady;              // registered + active vehicle + driver (decided by the backend)
extern volatile unsigned long locationEveryMs; // LOCATION interval while a trip runs (config `loc_s`)

void registrationBegin();            // load the saved state and print it
void applyConfig(const char *json);  // a config message arrived: check, save if changed, print
void setLocationSeconds(int s);      // remote `set loc` (5-300 s), saved; the next config wins
inline bool inService() { return regState == REG_REGISTERED; }

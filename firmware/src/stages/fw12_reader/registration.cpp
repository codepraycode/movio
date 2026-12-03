#include "registration.h"
#include "shared.h"
#include "feedback.h"
#include <ArduinoJson.h>
#include <Preferences.h>

volatile RegState regState = REG_WAITING;
volatile bool unitReady = false;
volatile unsigned long locationEveryMs = LOCATION_EVERY_MS;
static char vehicle[24] = ""; // plate of the unit's vehicle, only for printing

static const char *stateName(RegState s)
{
    switch (s)
    {
    case REG_REGISTERED:
        return "registered";
    case REG_REMOVED:
        return "removed";
    default:
        return "waiting";
    }
}

static void printState(const char *why)
{
    Serial.printf("[CFG] %s: %s%s, ready %s, vehicle %s, location every %lu s\n", why, stateName(regState),
                  inService() ? "" : " (OUT OF SERVICE: taps are refused)", unitReady ? "yes" : "no",
                  vehicle[0] ? vehicle : "none", locationEveryMs / 1000);
}

void registrationBegin()
{
    Preferences p;
    p.begin("cfg", false); // read-write: read-only fails (and logs an error) until the area exists
    bool saved = p.isKey("status");
    regState = (RegState)p.getUChar("status", REG_WAITING);
    if (regState > REG_REMOVED)
        regState = REG_WAITING;
    unitReady = p.getBool("ready", false);
    p.getString("vehicle", vehicle, sizeof(vehicle));
    locationEveryMs = p.getUShort("loc_s", LOCATION_EVERY_MS / 1000) * 1000UL;
    p.end();
    printState(saved ? "state saved in flash" : "no config received yet");
}

void setLocationSeconds(int s)
{
    locationEveryMs = (unsigned long)s * 1000UL;
    Preferences p;
    p.begin("cfg", false);
    p.putUShort("loc_s", (uint16_t)s);
    p.end();
    printState("location interval set");
}

// Example: {"v":1,"status":"registered","ready":true,"vehicle":"FUTA-001","loc_s":5}
void applyConfig(const char *json)
{
    Serial.printf("[CFG] received: %s\n", json);
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, json);
    if (err)
    {
        Serial.printf("[CFG] ignored: not valid JSON (%s)\n", err.c_str());
        return;
    }
    if (!doc["v"].isNull() && doc["v"].as<int>() != 1)
    { // a newer message layout: don't guess what it means, keep the current state
        Serial.println("[CFG] ignored: unknown version (keeping the current state)");
        return;
    }
    const char *status = doc["status"] | "";
    RegState next;
    if (strcmp(status, "registered") == 0)
        next = REG_REGISTERED;
    else if (strcmp(status, "waiting") == 0)
        next = REG_WAITING;
    else if (strcmp(status, "removed") == 0)
        next = REG_REMOVED;
    else
    {
        Serial.printf("[CFG] ignored: unknown status '%s'\n", status);
        return;
    }
    bool nextReady = doc["ready"] | false;
    const char *nextVehicle = doc["vehicle"] | ""; // null (no vehicle) also gives ""
    int locS = doc["loc_s"] | 5;
    if (locS < 5)
        locS = 5; // same limits as `set loc` (plan F4)
    if (locS > 300)
        locS = 300;

    bool changed = next != regState || nextReady != unitReady || strncmp(nextVehicle, vehicle, sizeof(vehicle) - 1) != 0 ||
                   (unsigned long)locS * 1000UL != locationEveryMs;
    if (!changed)
    { // the retained config arrives on every connect; don't rewrite flash for nothing
        Serial.println("[CFG] unchanged");
        return;
    }

    bool wasInService = inService();
    regState = next;
    unitReady = nextReady;
    strncpy(vehicle, nextVehicle, sizeof(vehicle) - 1);
    vehicle[sizeof(vehicle) - 1] = 0;
    locationEveryMs = (unsigned long)locS * 1000UL;

    Preferences p;
    p.begin("cfg", false);
    p.putUChar("status", regState);
    p.putBool("ready", unitReady);
    p.putString("vehicle", vehicle);
    p.putUShort("loc_s", (uint16_t)locS);
    p.end();
    printState("changed");

    // Taken out of service during a trip: stop the trip here. No TRIP_END is sent, because the
    // backend ignores records from a unit that is not registered anyway.
    if (wasInService && !inService() && tripActive)
    {
        tripActive = false;
        saveTrip(false);
        play(SND_END);
        Serial.println("[CFG] trip ended on the reader (unit out of service; nothing sent)");
    }
}

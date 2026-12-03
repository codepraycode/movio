// The send queue: every record the reader makes waits here until the modem task publishes it.
#pragma once
#include <Arduino.h>

struct Msg
{
    char line[112]; // the CSV record
    bool locFix;    // a LOCATION with a fix (the white LED blinks off when it is really sent)
    char uid[34];   // a tap's id: card UID or phone token ("" for other records), so it can leave the pending list
};

extern QueueHandle_t outQ; // taps and trips (40), sent first
extern QueueHandle_t locQ; // the latest LOCATION only (one slot, newest wins): never displaces a tap
extern volatile unsigned long sentCount, droppedCount;

void recordsBegin();                 // create the queues
void report(const char *event);      // TRIP_START / TRIP_END / LOCATION: print and queue
// A card or phone (`uid` = card UID or phone token): TAP in normal use, CARD while reading cards
// for linking (never charged). true = it is in the queue (just added or already waiting).
bool queueTap(const String &uid, const char *event = "TAP");
void pendingRemove(const char *uid); // modem task: this card's tap was really sent

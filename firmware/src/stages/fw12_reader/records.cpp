#include "records.h"
#include "shared.h"

QueueHandle_t outQ, locQ;
volatile unsigned long sentCount = 0, droppedCount = 0;

// Taps waiting in the send queue. Used only to answer "is this card already queued?".
// Both cores touch it (reader adds, modem task removes after sending), so it is guarded.
static const int MAX_PENDING = 40;
static char pendingUid[MAX_PENDING][34]; // card UID (up to 20 hex) or phone token (33)
static int pendingCount = 0;
static portMUX_TYPE pendingMux = portMUX_INITIALIZER_UNLOCKED;

static int pendingIndex(const char *uid)
{ // call only while holding pendingMux
    for (int i = 0; i < pendingCount; i++)
        if (strcmp(pendingUid[i], uid) == 0)
            return i;
    return -1;
}

void pendingRemove(const char *uid)
{
    portENTER_CRITICAL(&pendingMux);
    int i = pendingIndex(uid);
    if (i >= 0)
    {
        pendingCount--;
        if (i != pendingCount)
            memcpy(pendingUid[i], pendingUid[pendingCount], sizeof(pendingUid[i]));
    }
    portEXIT_CRITICAL(&pendingMux);
}

void recordsBegin()
{
    outQ = xQueueCreate(MAX_PENDING, sizeof(Msg));
    locQ = xQueueCreate(1, sizeof(Msg));
}

// ---- network time ----
// Two values that must change together (core 0 writes, core 1 reads), so they are guarded.
static uint32_t clockUnix = 0;
static unsigned long clockMillis = 0;
static portMUX_TYPE clockMux = portMUX_INITIALIZER_UNLOCKED;

void clockSet(uint32_t unixNow)
{
    portENTER_CRITICAL(&clockMux);
    clockUnix = unixNow;
    clockMillis = millis();
    portEXIT_CRITICAL(&clockMux);
}

uint32_t clockNow()
{
    portENTER_CRITICAL(&clockMux);
    uint32_t base = clockUnix;
    unsigned long at = clockMillis;
    portEXIT_CRITICAL(&clockMux);
    return base ? base + (millis() - at) / 1000 : 0;
}

// One record per event: EVENT,uid,trip,lat,lng,sats,uptime_ms,ts  (trip = 1 if a trip is running;
// ts = unix seconds from the network's clock, 0 if not known yet: the backend then uses its own time)
static void buildLine(Msg &m, const char *event, const String &uid)
{
    bool fix = gps.location.isValid() && gps.location.age() < 3000;
    if (fix)
        snprintf(m.line, sizeof(m.line), "%s,%s,%d,%.6f,%.6f,%u,%lu,%lu", event, uid.c_str(), tripActive ? 1 : 0,
                 gps.location.lat(), gps.location.lng(), (unsigned)gps.satellites.value(), millis(),
                 (unsigned long)clockNow());
    else
        snprintf(m.line, sizeof(m.line), "%s,%s,%d,NOFIX,NOFIX,0,%lu,%lu", event, uid.c_str(), tripActive ? 1 : 0, millis(),
                 (unsigned long)clockNow());
    m.locFix = fix && strcmp(event, "LOCATION") == 0;
    m.uid[0] = 0;
}

void report(const char *event)
{
    Msg m;
    buildLine(m, event, "");
    Serial.println(m.line);
    if (strcmp(event, "LOCATION") == 0)
    { // only the newest position matters: it replaces one that is still waiting
        xQueueOverwrite(locQ, &m);
        return;
    }
    if (xQueueSend(outQ, &m, 0) != pdTRUE)
    {
        droppedCount++;
        Serial.println("[NET] queue full - record dropped");
    }
}

// No other checks - the backend decides what the tap means.
bool queueTap(const String &uid, const char *event)
{
    portENTER_CRITICAL(&pendingMux);
    bool already = pendingIndex(uid.c_str()) >= 0;
    bool room = pendingCount < MAX_PENDING;
    if (!already && room)
    {
        strncpy(pendingUid[pendingCount], uid.c_str(), sizeof(pendingUid[0]) - 1);
        pendingUid[pendingCount][sizeof(pendingUid[0]) - 1] = 0;
        pendingCount++;
    }
    portEXIT_CRITICAL(&pendingMux);
    if (already)
    {
        Serial.printf("%s_QUEUED_ALREADY,%s\n", event, uid.c_str());
        return true;
    }
    if (!room)
        return false;

    Msg m;
    buildLine(m, event, uid);
    strncpy(m.uid, uid.c_str(), sizeof(m.uid) - 1);
    m.uid[sizeof(m.uid) - 1] = 0;
    Serial.println(m.line);
    if (xQueueSend(outQ, &m, 0) != pdTRUE)
    { // queue full: undo, report failure
        pendingRemove(uid.c_str());
        droppedCount++;
        return false;
    }
    return true;
}

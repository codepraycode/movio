// SIM7070G modem task (core 0): switch the module on, register on MTN 2G, open data, connect MQTT,
// subscribe to this unit's config and cmd topics, then publish queued records one by one,
// reconnecting whenever the session drops.
#pragma once
#include <Arduino.h>

// A message from the backend, handed from the modem task (core 0) to loop() (core 1).
struct Inbound
{
    bool isConfig;      // true = .../config, false = .../cmd
    char payload[200];  // config JSON is under 200 bytes (contract); longer is cut off and then refused
};
extern QueueHandle_t inQ;

// A health report or a console line, from loop() (core 1) to the modem task. Sent with QoS 0
// (a lost line is not worth a resend on 2G), after any waiting records, at most one per second.
struct Outbound
{
    bool isHealth;  // true = .../health (JSON), false = .../diag (one console line)
    char text[240]; // the backend takes up to 512 bytes; ours stay well under
};
extern QueueHandle_t ctlQ;

extern volatile int csqNow;          // signal 0-31, 99 = unknown (AT+CSQ, read every 30 s)
extern volatile bool justConnected;  // set after each MQTT connect: send a health report now

void modemStart(); // start the modem task on core 0

// Connection faults, for the fault watch (watch.h): drops since start-up, modem restarts / found off
// (counted after the first connection only), when the last drop began and why. modemPowerFlag is set
// by the modem task and cleared by loop() once it has beeped.
extern volatile unsigned long netDrops, modemPowerEvents, netDownAt;
extern volatile bool modemPowerFlag;
extern char netDropWhy[48];

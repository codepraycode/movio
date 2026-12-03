// Fault watch: the 04w_gps_wiggle idea, for every part of the box.
// It runs all the time, so a fault is counted even when nobody is looking (the `status` line shows
// the counts). While a remote check of that part runs, each fault is also sent to the console at
// once, with a sound, so one person can wiggle wires at the box while another reads the console.
//
//   GPS (during `gps`):  the check is for the satellite fix; these say why a fix may not come.
//                        restart = the GPS printed its start-up banner ("u-blox ag"): its power dipped
//                        -> red on 3 s + one long LOW beep (as 05f_gps_field)
//                        data lost = no byte from the GPS for 3 s: power or the GPS TX -> G16 wire
//                        -> three short LOW beeps (red blinks every 2 s meanwhile); "data back" when it returns
//                        Alarms are low-pitched (1 kHz), so they are never mistaken for the fix beeps.
//   NFC (during `nfc`):  the PN532 stalled or stopped answering and was restarted: I2C wires or 3.3 V
//                        -> red on 1 s + one long low beep; a line when it answers again
//   Modem (no check of its own; lines use the id "-"): the modem restarted or was found off (its own
//                        5 V supply or the PWRKEY wire) -> one long low beep during any check;
//                        every connection drop -> a line only.
//                        It can't talk while it is down, so its lines arrive when it is back online,
//                        followed by "back online after N s offline: <why>".
// A GPS check alarms for the GPS, an NFC check for the card reader; the modem's power alarm sounds in
// any check (engineer's decision, 3 Dec 2026), its console line says it was the modem.
#pragma once
#include <Arduino.h>

extern volatile unsigned long gpsRestarts, gpsDataLosses, gpsReports;
extern volatile bool gpsDataLost;

void gpsWatchByte(char c); // every byte read from the GPS (core 1, from feedGps)
void watchLoop();          // every loop(): GPS data gaps, modem events
// The PN532 had a problem (alarm = true) or recovered (alarm = false). Called by nfc.cpp (core 1).
void watchNfc(bool alarm, const char *fmt, ...);

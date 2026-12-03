# TapTrace firmware (ESP32)

Firmware for the TapTrace vehicle reader: ESP32 + PN532 (NFC, I2C) + NEO-6M (GPS) + SIM7070G (MTN 2G, MQTT).
Hardware, pin map, power and measured results: [docs/HARDWARE.md](../docs/HARDWARE.md). MQTT topics and payloads: [docs/ARCHITECTURE.md › MQTT contract](../docs/ARCHITECTURE.md#mqtt-contract).

## Build and upload
Requirements: VS Code + PlatformIO, Linux user in the `dialout` group, ModemManager disabled.

```bash
cd firmware
pio run -e fw12_reader -t upload      # current main firmware (12.1)
pio device monitor -e fw12_reader
```
After uploading anything that uses the PN532, unplug USB for 10 s so the PN532 resets.

## Environments (one per bench stage)
| Env | Purpose |
| --- | --- |
| `01_board_check` | Chip info / serial sanity |
| `02_i2c_scanner` | Find the PN532 (0x24) |
| `03_pn532_uid` | Card UID reader, bus recovery, read-cycle timing |
| `04_gps_raw` | Raw NMEA |
| `04w_gps_wiggle` | GPS power wiggle test (beeps when the GPS restarts or its data stops) |
| `05_gps_fix` | Fix, satellites, HDOP |
| `05q_gps_quiet` | ESP32 asleep; watch the GPS LED |
| `05f_gps_field` | Field test with sounds/lights + saved summary |
| `06_outputs` | LEDs / buzzer / button |
| `07_reader_core` | Offline reader (CSV on serial) |
| `09_sim_bridge` | Serial ↔ modem bridge |
| `09b_sim_probe` | Bridge at 9600 + probe/invert/baud/PWRKEY keys |
| `fw10_reader` | Firmware 10: reader + modem task, publishes records over MQTT (public test broker) |
| `fw11_reader` | Firmware 11.1: naive reader with send queue, flespi; known-good fallback |
| `fw12_reader` | Firmware 12: + config (registration), health, remote checks, fault watch |

Reader firmwares are named `fwNN_reader` (NN = firmware version); bench stages keep their stage numbers.

## Pin map (summary)
PN532 SDA/SCL 21/22 (4.7 kΩ pull-ups) · GPS 16/17 (5 V) · SIM T→32, R←33 (direct, 9600) · PWRKEY 25 via 1 kΩ + 2N2222A · LEDs green 26, red 27, white 14 (100 Ω) · buzzer module I/O 4 (3.3 V, idle HIGH) · button 13 · EN–GND 100 µF.

## Secrets
Broker credentials go in `include/secrets.h` (gitignored), copied from `include/secrets.example.h`. Never put passwords in `src/`.

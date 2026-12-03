# TapTrace hardware

TapTrace is MovIO's vehicle reader. It reads students' NFC cards, tracks the vehicle's position, and reports both to the cloud over the mobile network. This page describes the **bench prototype as built and measured** (November–December 2026). The design for a pilot vehicle is at the end.

## Contents

1. [Block diagram](#block-diagram)
2. [Parts](#parts)
3. [Pin map](#pin-map)
4. [Power](#power)
5. [Lights and sounds](#lights-and-sounds)
6. [Firmware](#firmware)
7. [Measured results](#measured-results)
8. [Problems found and fixed](#problems-found-and-fixed)
9. [Towards a vehicle unit](#towards-a-vehicle-unit)

## Block diagram

```mermaid
flowchart LR
    PB1["Power bank 1 (5 V)"] --> ESP
    PB2["Power bank 2 (5 V)"] --> SIM
    subgraph Box["PVC enclosure"]
        ESP["ESP32 DevKit"]
        NFC["PN532 NFC<br/>(I2C)"]
        GPS["NEO-6M GPS<br/>(UART2)"]
        SIM["SIM7070G<br/>(UART1)"]
        UI["LEDs · buzzer<br/>trip button"]
    end
    ESP <-->|"G21/G22 · 100 kHz"| NFC
    GPS -->|"G16 · 9600 baud"| ESP
    ESP <-->|"G32/G33 · 9600 baud<br/>PWRKEY via G25"| SIM
    ESP --> UI
    GANT(["GPS patch antenna<br/>on top of the box"]) --- GPS
    LANT(["LTE antenna<br/>outside the box"]) --- SIM
```

## Parts

| Part | Details |
| --- | --- |
| **ESP32 DevKit** | ESP32-D0WD-V3 rev 3, 38-pin, CP2102 USB-serial, 4 MB flash |
| **PN532 V3 NFC module** | I2C mode (DIP switch 1 = ON, 2 = OFF). Reads MIFARE cards through the PVC wall |
| **NEO-6M GPS** (GY-GPS6MV2) | 25 × 25 mm ceramic patch antenna, mounted flat on top of the box |
| **SIM7070G** | On an AND Technologies BK-7000 V2 breakout. Flexible LTE strip antenna on the LTE u.FL socket, **outside** the box. Micro-SIM, MTN, NIN-registered with a data plan |
| **MH-FMD buzzer module** | Passive buzzer with its own transistor, active low |
| **LEDs** | Green, red and white, 5 mm, 100 Ω each |
| **Trip button** | 12 × 12 mm tactile switch in a cable gland on the box wall |
| **Enclosure** | White PVC junction box, cable glands, power outside the box |

## Pin map

| Function | ESP32 pin | Notes |
| --- | --- | --- |
| PN532 SDA / SCL | **G21 / G22** | External 4.7 kΩ pull-ups to 3.3 V (the module has none); 100 kHz |
| GPS TX → ESP RX | **G16** | UART2, 9600 baud |
| GPS RX ← ESP TX | **G17** | |
| SIM TX → ESP RX | **G32** | UART1, 9600 baud |
| SIM RX ← ESP TX | **G33** | Direct wire; the breakout has a level-shifting transistor stage built for 3.3 V boards |
| SIM PWRKEY | **G25** → 1 kΩ → 2N2222A base | Emitter to GND, collector to PWRKEY. G25 HIGH for 1.5 s toggles the modem on or off |
| Green / red / white LED | **G26 / G27 / G14** | 100 Ω each (~13 mA) |
| Buzzer | **G4** | Module powered from 3.3 V; driven at 2.7 kHz; the pin idles HIGH (silent) |
| Trip button | **G13** | `INPUT_PULLUP`, switches to GND |
| EN (reset) | **EN → 100 µF → GND** | Slows reset release so the board starts reliably from a power bank |

## Power

- **Two rails on the breadboard:** 3.3 V from the ESP32 regulator for the PN532 and buzzer, and 5 V (USB) for the GPS. The NEO-6M browns out on 3.3 V and needs 5 V.
- **The ESP32 and the SIM board need separate 5 V sources.** On one power bank, the modem's 2 W transmit bursts tripped the bank's protection. Two power banks, or a power bank plus a wall charger, work.
- The SIM board is powered through its own micro-USB, never through USB and the V pin together. **Cable quality matters**: a thin USB cable stopped the modem registering.

## Lights and sounds

**Firmware 11 and 12 (current).** The reader doesn't decide who may board; the backend does.

| Signal | Meaning |
| --- | --- |
| Green + quick double beep | Card tap queued to send (or already waiting) |
| Red + long beep | Tap could not be queued (queue full), or the unit is out of service. Firmware 12.2 also: a phone with the MovIO app that isn't linked, or a phone tapped while reading cards for linking |
| 1 beep / 3 beeps on the button | Trip started / trip ended |
| White LED steady, short blink-offs | On a trip; position sent |
| White LED flashing at 2 Hz | On a trip, no GPS fix |
| White LED steady, no blinks | On a trip, nothing getting through the network |
| White LED: two short blinks every 2 s | Out of service (waiting for registration, or removed) |
| Low-pitched (1 kHz) alarms | Fault watch: a part restarted or stopped sending data. Never confused with the normal 2.7 kHz sounds |

What happens to each kind of item on the lid (cards, phones, bank cards, stickers), and what the backend then does: [TAPPING.md](TAPPING.md). Firmware 12.2 reads linked phones (written and compiled, not yet run on the board).

## Firmware

Source: [`firmware/`](../firmware/README.md). Built with PlatformIO (ESP32 Arduino core 2.0.17). **Each bench stage is its own build environment**, so every part could be brought up and tested on its own before being combined.

| Stage | What it proves |
| --- | --- |
| `01_board_check`, `02_i2c_scanner` | Board alive; PN532 found at 0x24 |
| `03_pn532_uid`, `03n_nfc_lab` | Card reading, read timing, live tuning of the NFC settings |
| `04_gps_raw`, `04w_gps_wiggle`, `05_gps_fix`, `05q_gps_quiet`, `05f_gps_field` | GPS wiring, power stability, fix quality, field test with a saved summary |
| `06_outputs` | LEDs, buzzer, button |
| `07_reader_core` | Offline reader: NFC + GPS + feedback |
| `09_sim_bridge`, `09b_sim_probe` | Talking to the modem; baud and polarity probing; PWRKEY |
| `fw10_reader` | First online reader: FreeRTOS modem task, MQTT, publish queue, auto-reconnect |
| `fw11_reader` | Simple reader: every card arrival is queued and sent; the backend decides |
| `fw12_reader` | Current: split into modules; receives `config` and `cmd`; sends `health` and `diag`; fault watch; remote GPS/NFC checks |

**Design rules:**

- **Two tasks.** Card reading, lights, buzzer and the button run on core 1 and never wait on the network. The modem task on core 0 owns the cellular UART.
- **Nothing blocks.** Sounds and light timeouts run on timers, so cards are read even while feedback plays.
- **One event per physical tap.** A card is reported when it arrives. It counts as lifted after 3 missed checks and 400 ms.
- **Self-healing.** The firmware recovers a stuck I2C bus, restarts the PN532 when its checks slow down, and reconnects the modem automatically. At start-up it tunes the PN532 settings for the fastest reliable configuration.
- **Secrets stay out of the source.** The broker token lives in `firmware/include/secrets.h`, which is git-ignored (template: `secrets.example.h`).

## Measured results

All figures were measured on the bench prototype.

| Area | Result |
| --- | --- |
| **NFC read** | ~17–21 ms per card check (~59 checks/s) after fixes. It was ~1,030 ms per read before (see below) |
| **GPS, cold start** | Beside a building: no fix. In an open compound with the antenna on top of the box: **first fix in 144 s**, up to 16 satellites in view and 10 used, **best HDOP 0.9** |
| **GPS, hot start** | Fix **4 s** after a restart |
| **Cellular** | Registered on MTN Nigeria (621-30), GSM 900, −48 to −75 dBm. Data session up; carrier-NAT private address |
| **Latency** | Ping to 8.8.8.8 over 2G: 236–449 ms, about 1 in 3 lost (typical for 2G) |
| **MQTT delivery** | **32 of 32** records delivered over MTN 2G, each about 1 s after creation |

End-to-end tap-to-result latency, data use per day and uptime are the next measurements.

## Problems found and fixed

Each of these cost real bench time. They are written down so nobody has to rediscover them.

| Symptom | Cause | Fix |
| --- | --- | --- |
| Card reads took ~1 s | The default I2C timeout (~1 s) expired during PN532 clock stretching | I2C bus recovery plus `Wire.setTimeOut(25)` |
| Erratic NFC | Board resting on the laptop's metal case, shorting pins; no I2C pull-ups | Moved off metal; added external 4.7 kΩ pull-ups |
| GPS rebooted in a loop | NEO-6M regulator browning out on 3.3 V | Powered from 5 V |
| Board wouldn't start unattended on a power bank | Reset released too early | 100 µF on EN |
| "Failed to connect to ESP32" when uploading | That EN capacitor slows the auto-reset | Custom reset sequence in `firmware/esptool.cfg` (holds BOOT low for 2 s) |
| ESP32 reset exactly when the data session opened | 900 MHz bursts from the LTE antenna **inside** the box were picked up by the jumper wires | Antenna moved **outside** the box |
| ESP32 restarts and modem cut-outs on one power bank | Bank's output protection tripped on transmit bursts | Separate 5 V supplies |
| Modem wouldn't register | Thin USB cable | Better cable |
| Buzzer couldn't be silenced | Module on 5 V, ESP32 pin at 3.3 V can't switch it off | Module on 3.3 V |

## Towards a vehicle unit

The prototype is jumper-wired on a breadboard. Planned for a pilot unit:

- **Soldered board** (then a PCB), shorter UART wires, a second ground wire to the modem.
- **LTE Cat-1 modem** (for example the A7670), because MTN doesn't publicly offer LTE-M or NB-IoT, and the SIM7070G can't use ordinary 4G.
- **Vehicle power:** 12/24 V → buck converter to 5 V, with fuse, TVS protection and a BMS-protected backup battery.
- **External roof antenna** on a u.FL–SMA pigtail.
- **IP54-rated, sealed enclosure.** Ants got into the prototype during field tests.
- Lights through the lid next to the tap spot.
- **TLS** to the broker once the SIM7070G TLS test passes.
- **Card authentication with keys**, not the UID alone.

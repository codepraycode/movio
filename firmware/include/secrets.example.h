// Copy to secrets.h (gitignored) and fill in. Never commit secrets.h.
#pragma once
#define MQTT_HOST      "mqtt.flespi.io"
// 1883 = plain MQTT. Firmware 11 does not set up TLS on the SIM7070G yet (CLAUDE.md §9.5,
// tests B/C), so 8883 will NOT connect with this firmware. Known limitation: the token
// crosses MTN unencrypted until TLS is added.
#define MQTT_PORT      1883
#define MQTT_USER      "paste-this-reader's-flespi-token"        // the token is the username
#define MQTT_PASS      ""                                        // flespi needs no password
#define DEVICE_ID      "taptrace-01"                             // registered unit code; must match the token's ACL
#define APN            "web.gprs.mtnnigeria.net"

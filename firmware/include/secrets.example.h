// Copy to secrets.h (gitignored) and fill in. Never commit secrets.h.
#pragma once
#define MQTT_HOST      "mqtt.flespi.io"
#define MQTT_PORT      8883
#define MQTT_USER      "paste-this-reader's-flespi-token"        // the token is the username
#define MQTT_PASS      ""                                        // flespi needs no password
#define DEVICE_ID      "taptrace-01"                             // topic name; must match the token's ACL
#define APN            "web.gprs.mtnnigeria.net"

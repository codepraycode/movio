#!/usr/bin/env bash
#
# DEPRECATED (1 December 2026): a real TapTrace unit exists, so the simulators are no
# longer used or maintained. Kept for reference.
#
# Plays TapTrace from the laptop: sends the same CSV records firmware 11 sends,
# through flespi, logged in with the READER's token. Use it to test the deployed
# backend bridge without the hardware.
#
# Usage:
#   scripts/taptrace-fake.sh start              # trip starts (the button)
#   scripts/taptrace-fake.sh tap C137606A       # a card tap
#   scripts/taptrace-fake.sh location           # one GPS point (FUTA test position)
#   scripts/taptrace-fake.sh end                # trip ends
#
# Set MQTT_READER_TOKEN in your shell, or it asks (typing is hidden).
# Never write the token into this file: the repo goes public.
# Needs backend/node_modules (yarn install in backend/).
set -euo pipefail
cd "$(dirname "$0")/../backend"
echo "DEPRECATED: the simulators are no longer maintained. Use a real TapTrace unit." >&2

HOST="${MQTT_HOST:-mqtt.flespi.io}"
PORT="${MQTT_PORT:-8883}" # TLS from the laptop; the reader itself uses 1883 for now
DEVICE="${DEVICE_ID:-taptrace-01}"
BIN="node_modules/.bin"
[ -x "$BIN/mqtt_pub" ] || { echo "✗ backend/node_modules is missing the mqtt package (run yarn install in backend/)." >&2; exit 1; }

TOKEN="${MQTT_READER_TOKEN:-}"
[ -n "$TOKEN" ] || { read -rsp "Reader token ($DEVICE): " TOKEN; echo; }

LAT="7.288372" LNG="5.150457" # position from the GPS field test (FUTA)
UPTIME="$(date +%s)000"       # any increasing number; the reader sends its uptime here

case "${1:-}" in
  start)    LINE="TRIP_START,,1,$LAT,$LNG,9,$UPTIME" ;;
  end)      LINE="TRIP_END,,0,$LAT,$LNG,9,$UPTIME" ;;
  location) LINE="LOCATION,,1,$LAT,$LNG,9,$UPTIME" ;;
  tap)      [ -n "${2:-}" ] || { echo "Usage: $0 tap <UID>" >&2; exit 1; }
            LINE="TAP,$(echo "$2" | tr 'a-f' 'A-F'),1,$LAT,$LNG,9,$UPTIME" ;;
  *)        echo "Usage: $0 start | tap <UID> | location | end" >&2; exit 1 ;;
esac

TOPIC="movio/taptrace/$DEVICE/events"
if timeout 20 "$BIN/mqtt_pub" -h "$HOST" -p "$PORT" -l mqtts -u "$TOKEN" -q 1 -t "$TOPIC" -m "$LINE"; then
  echo "✓ sent to $TOPIC: $LINE"
  echo "  Now check the Render logs for: TapTrace $DEVICE: ..."
else
  echo "✗ not sent (token, network or the token's topic rules?)" >&2
  exit 1
fi

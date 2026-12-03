#!/usr/bin/env bash
#
# Operator console for ONE TapTrace unit, from the laptop (plan step B4).
# Shows everything the unit says on its `diag` and `config` topics, and sends it commands
# on `cmd` that you type. Use it at the bench, or when the dashboard is not reachable.
#
# Usage:  scripts/taptrace-console.sh taptrace-01
#
# It asks for the operator token (typing is hidden), or reads MQTT_OPERATOR_TOKEN. The token
# is the flespi ACL token `movio-operator` (docs: CLAUDE.md §9.5). Never write it into this
# file: the repo goes public. Note that the MQTT tool takes the token as an argument, so it is
# visible to other users of this laptop in `ps` while the console runs.
#
# Differences from the dashboard (Fleet > Checks):
#   - Nothing is checked for you. The dashboard only sends to an online unit and never
#     during a trip; here the unit itself is the only judge (it answers "err ...").
#   - The backend does not keep these commands. Their answers show up in the dashboard's
#     console as plain lines, because the command numbers used here (9xxxxxxxx) are
#     never the backend's own.
#
# For a local broker: MQTT_HOST=localhost MQTT_PORT=1883 MQTT_PROTOCOL=mqtt
# Needs the backend's packages installed (backend/node_modules).
set -uo pipefail
cd "$(dirname "$0")/../backend"

CODE="${1:-}"
if ! [[ "$CODE" =~ ^[a-z0-9-]{3,32}$ ]]; then
  echo "Usage: scripts/taptrace-console.sh <unit code>   e.g. taptrace-01" >&2
  exit 2
fi

HOST="${MQTT_HOST:-mqtt.flespi.io}"
PORT="${MQTT_PORT:-8883}" # TLS
PROTO="${MQTT_PROTOCOL:-mqtts}"
BIN="node_modules/.bin"
[ -x "$BIN/mqtt_sub" ] || { echo "✗ backend/node_modules is missing the mqtt package." >&2; exit 1; }

TOKEN="${MQTT_OPERATOR_TOKEN:-}"
[ -n "$TOKEN" ] || { read -rsp "Operator token: " TOKEN; echo; }
[ -n "$TOKEN" ] || { echo "✗ The operator token is needed." >&2; exit 1; }

# Command numbers: far above the backend's own (it counts up from 1), so an answer to a
# command typed here is never mistaken for an answer to a dashboard command.
ID=$((900000000 + RANDOM * RANDOM % 90000000))

conn=(-h "$HOST" -p "$PORT" -l "$PROTO" -u "$TOKEN")

help() {
  cat <<'HELP'
Commands (each is sent to the unit as "<number> <command>"):
  status              one line about the unit
  gps [min]           GPS check, every 10 s (default 10 minutes)
  nfc [min]           card-reader check
  test                one pass of the lights and sounds
  retune              redo the card-reader self-tuning (cards away)
  enrol [min]         card-reading mode (taps are sent as CARD records)
  set loc <seconds>   how often a location is sent while on a trip (5-300)
  stop                end any check
  restart             restart the unit
  help                this list        quit (or Ctrl-D)   leave
Lines from the unit appear as they arrive: "diag <number> <text>" and "config {...}".
HELP
}

# Returns 0 when the line is a command we know how to send.
valid() {
  local cmd="${1%% *}" rest=""
  [ "$1" = "$cmd" ] || rest="${1#* }"
  case "$cmd" in
    status | test | retune | stop | restart) [ -z "$rest" ] ;;
    gps | nfc | enrol) [ -z "$rest" ] || { [[ "$rest" =~ ^[0-9]{1,2}$ ]] && [ "$rest" -ge 1 ] && [ "$rest" -le 60 ]; } ;;
    set) [[ "$rest" =~ ^loc\ ([0-9]{1,3})$ ]] && [ "${BASH_REMATCH[1]}" -ge 5 ] && [ "${BASH_REMATCH[1]}" -le 300 ] ;;
    *) return 1 ;;
  esac
}

cleanup() { kill $(jobs -p) 2>/dev/null || true; }
trap cleanup EXIT

# One line per message: time, then topic without the common prefix, then the text.
show() {
  while IFS= read -r line; do
    printf '\r\033[K%s  %s\n> ' "$(date +%H:%M:%S)" "${line#movio/taptrace/$CODE/}"
  done
}
for topic in diag config; do
  "$BIN/mqtt_sub" "${conn[@]}" -t "movio/taptrace/$CODE/$topic" -q 1 -v 2>&1 | show &
done

echo "Connecting to $HOST:$PORT as the operator, watching $CODE ..."
sleep 3
if ! kill -0 $(jobs -p | head -1) 2>/dev/null; then
  echo "✗ Could not subscribe (wrong token, no network, or the token may not read these topics)." >&2
  exit 1
fi
echo "Ready. Type a command ('help' lists them). The unit's current config is shown first if it has one."

while true; do
  printf '> '
  IFS= read -r line || break
  line="$(echo "$line" | tr -s ' ' | sed 's/^ //; s/ $//')"
  case "$line" in
    "") continue ;;
    quit | exit) break ;;
    help | '?') help; continue ;;
  esac
  if ! valid "$line"; then
    echo "Not a command I can send. Type 'help'."
    continue
  fi
  ID=$((ID + 1))
  if timeout 15 "$BIN/mqtt_pub" "${conn[@]}" -t "movio/taptrace/$CODE/cmd" -q 1 -m "$ID $line" >/dev/null 2>&1; then
    echo "sent  $ID $line"
  else
    echo "✗ not sent (the broker refused or could not be reached)."
  fi
done

# Typed input is over (Ctrl-D, or a script feeding the console): give late answers a moment.
[ -t 0 ] || sleep 3
echo

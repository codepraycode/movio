#!/usr/bin/env bash
#
# Checks the MQTT broker and the two logins from the laptop:
#   1. reader  -> backend   (a record reaches the backend)
#   2. backend -> reader    (a message on the unit's config topic and on its cmd topic reaches the reader)
#   3. the reader may NOT publish under another device's topic
#   4. the reader may NOT publish its own config (only the backend sets a unit's registration)
#
# Usage:  scripts/mqtt-check.sh            # asks for the two tokens (typing is hidden)
# Or set MQTT_BACKEND_TOKEN and MQTT_READER_TOKEN in your shell.
# Never write tokens into this file: the repo goes public.
#
# Needs the backend's packages installed (backend/node_modules).
set -euo pipefail
cd "$(dirname "$0")/../backend"

HOST="${MQTT_HOST:-mqtt.flespi.io}"
PORT="${MQTT_PORT:-8883}" # TLS
DEVICE="${DEVICE_ID:-taptrace-01}"
BIN="node_modules/.bin"
[ -x "$BIN/mqtt_sub" ] || { echo "✗ backend/node_modules is missing the mqtt package." >&2; exit 1; }

BACKEND="${MQTT_BACKEND_TOKEN:-}"
READER="${MQTT_READER_TOKEN:-}"
[ -n "$BACKEND" ] || { read -rsp "Backend token: " BACKEND; echo; }
[ -n "$READER" ] || { read -rsp "Reader token:  " READER; echo; }
[ -n "$BACKEND" ] && [ -n "$READER" ] || { echo "✗ Both tokens are needed." >&2; exit 1; }

OUT="$(mktemp -d)"
cleanup() { kill $(jobs -p) 2>/dev/null || true; rm -rf "$OUT"; }
trap cleanup EXIT

conn=(-h "$HOST" -p "$PORT" -l mqtts)
publish() { timeout 15 "$BIN/mqtt_pub" "${conn[@]}" -u "$1" -t "$2" -q 1 -m "$3" >>"$OUT/pub.log" 2>&1 || true; }

run_id="check-$$-$RANDOM" # unique, so an old message can't count as a pass

echo "Connecting to $HOST:$PORT ..."
"$BIN/mqtt_sub" "${conn[@]}" -u "$BACKEND" -t 'movio/taptrace/+/+' -v >"$OUT/backend.log" 2>&1 &
"$BIN/mqtt_sub" "${conn[@]}" -u "$READER" -t "movio/taptrace/$DEVICE/config" -v >"$OUT/reader.log" 2>&1 &
"$BIN/mqtt_sub" "${conn[@]}" -u "$READER" -t "movio/taptrace/$DEVICE/cmd" -v >"$OUT/readercmd.log" 2>&1 &
sleep 4 # let all subscriptions settle

publish "$READER" "movio/taptrace/$DEVICE/status" "$run_id-up"
# Neither is retained (no -r), so the check never overwrites the unit's real config, and no
# firmware treats "check-..." as a command.
publish "$BACKEND" "movio/taptrace/$DEVICE/config" "$run_id-cfgdown"
publish "$BACKEND" "movio/taptrace/$DEVICE/cmd" "$run_id-cmddown"
publish "$READER" "movio/taptrace/other-device/status" "$run_id-blocked"
# Not retained either, so even if the rule were wrong it could not replace the unit's real config.
publish "$READER" "movio/taptrace/$DEVICE/config" "$run_id-selfconfig"
sleep 4

failed=0
result() { if [ "$1" = ok ]; then echo "✓ $2"; else echo "✗ $2"; failed=1; fi; }
seen() { grep -q -- "$run_id-$1" "$OUT/$2.log"; }

if seen up backend; then result ok "reader -> backend"; else result no "reader -> backend"; fi
if seen cfgdown reader; then result ok "backend -> reader (config)"; else result no "backend -> reader (config)"; fi
if seen cmddown readercmd; then result ok "backend -> reader (cmd)"; else result no "backend -> reader (cmd)"; fi
if ! seen up backend; then
  result no "topic limit: not tested (the reader's allowed message did not arrive)"
elif seen blocked backend; then
  result no "topic limit: the reader CAN publish under another device - tighten its token"
else
  result ok "topic limit: reader blocked from another device's topic"
fi
if ! seen up backend; then
  result no "config limit: not tested (the reader's allowed message did not arrive)"
elif seen selfconfig backend; then
  result no "config limit: the reader CAN publish its own config - publish only events, status, health, diag"
else
  result ok "config limit: reader cannot set its own config"
fi

if [ "$failed" -ne 0 ]; then
  echo "--- messages from the MQTT tool (no tokens are printed here)"
  grep -hiE 'error|refused|not authorized' "$OUT"/*.log | sort -u | head -5 || true
fi
exit "$failed"

#!/usr/bin/env bash
#
# MovIO release helper: build the release APK and put it on the phone.
# (For day-to-day development against the laptop's backend, use ./run.sh.)
#
# Usage:
#   ./release.sh            # build, then install and open the app
#   ./release.sh build      # build the APK only
#   ./release.sh install    # install the APK that is already built
#   ./release.sh phone      # just check that adb can use the phone
#
#   MOVIO_API_URL=http://192.168.1.50:4000/api/v1 ./release.sh   # another backend
#   ANDROID_SERIAL=<serial> ./release.sh install                 # if several devices
#
set -euo pipefail
cd "$(dirname "$0")" # always run from the mobile/ dir, wherever it's invoked

API_URL="${MOVIO_API_URL:-https://movio-backend-o1o3.onrender.com/api/v1}"
API_URL="${API_URL%/}"                          # drop a trailing slash
API_URL="${API_URL%/api/v1}/api/v1"             # the app needs /api/v1; add it if left off
APK="build/app/outputs/flutter-apk/app-release.apk"
APP_ID="com.example.mobile"

die() { echo "✗ $*" >&2; exit 1; }

# "serial state" for every device adb knows about.
list_devices() { adb devices | awk 'NR > 1 && NF >= 2 { print $1, $2 }'; }

# Prints the serial of a phone that is ready to use, or says what to fix.
find_phone() {
  command -v adb >/dev/null || die "adb is not on PATH."
  local devices ready
  devices="$(list_devices)"

  if [ -z "$devices" ]; then
    # A long-running adb server can stop noticing newly plugged-in phones.
    echo "No phone listed - restarting the adb server..." >&2
    adb kill-server >/dev/null 2>&1 || true
    adb start-server >/dev/null 2>&1
    sleep 3
    devices="$(list_devices)"
  fi
  [ -n "$devices" ] || die "No phone found. Use a data cable (not charge-only) and turn on
  Developer options → USB debugging. 'lsusb' should list the phone."

  ready="$(awk '$2 == "device" { print $1 }' <<<"$devices")"
  if [ -z "$ready" ]; then
    case "$devices" in
      *unauthorized*) die "Unlock the phone and tap 'Allow' on the USB debugging prompt, then run this again." ;;
      *) die "Phone found but not ready: $devices (unplug it and plug it in again)." ;;
    esac
  fi

  if [ -n "${ANDROID_SERIAL:-}" ]; then
    grep -qx "$ANDROID_SERIAL" <<<"$ready" || die "Device $ANDROID_SERIAL is not ready."
    ready="$ANDROID_SERIAL"
  elif [ "$(wc -l <<<"$ready")" -gt 1 ]; then
    die "More than one device. Pick one with ANDROID_SERIAL=<serial>:
$ready"
  fi
  echo "$ready"
}

# Gradle keeps a background process holding a few GB of RAM after a build.
stop_gradle() { (cd android && ./gradlew --stop >/dev/null 2>&1) || true; }

build_apk() {
  command -v flutter >/dev/null || die "flutter is not on PATH."

  # Warn only: the app can be built while the backend is down.
  local health="${API_URL%/api/v1}/health"
  curl -fsS -m 10 "$health" >/dev/null 2>&1 || echo "! $health did not answer - building anyway."

  echo "Building release APK for $API_URL"
  trap stop_gradle EXIT # runs even if the build fails or you press Ctrl+C

  # Phones are ARM; skipping x86_64 (emulators) makes the build quicker and smaller.
  flutter build apk --release \
    --target-platform android-arm,android-arm64 \
    --dart-define="API_BASE_URL=$API_URL"
}

install_apk() {
  [ -f "$APK" ] || die "No APK yet. Run: ./release.sh build"
  local serial model
  serial="$(find_phone)"
  model="$(adb -s "$serial" shell getprop ro.product.model | tr -d '\r')"

  echo "Installing on $model (APK built $(date -r "$APK" '+%d %b, %H:%M'))"
  adb -s "$serial" install -r "$APK" || die "Install failed. If it says INSTALL_FAILED_UPDATE_INCOMPATIBLE, run
  'adb uninstall $APP_ID' (this logs you out of the app), then ./release.sh install"

  # Open the app.
  adb -s "$serial" shell monkey -p "$APP_ID" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
  echo "✓ Installed on $model"
}

case "${1:-all}" in
  build) build_apk ;;
  install) install_apk ;;
  phone) serial="$(find_phone)" && echo "✓ Phone ready: $serial" ;;
  all)
    # Check the phone first, so you can fix it while the build runs.
    (find_phone >/dev/null) || echo "! The build will continue; fix the phone before it finishes."
    build_apk
    install_apk
    ;;
  *) die "Unknown command '$1'. Use: build, install, phone (or nothing for build + install)." ;;
esac

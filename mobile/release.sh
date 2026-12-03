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
#   ./release.sh publish    # build the download files and publish them as a GitHub Release
#                           # (the website's /download page and the app's update notice read it)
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
APP_ID="com.movioapp.app"

# The app's version, from pubspec.yaml ("version: 1.2.0+5" -> 1.2.0). Built into the
# app so it can tell when GitHub has a newer release (Profile > update notice).
APP_VERSION="$(sed -n 's/^version: *\([0-9][0-9.]*\).*/\1/p' pubspec.yaml)"
[ -n "$APP_VERSION" ] || { echo "✗ No version in pubspec.yaml" >&2; exit 1; }
# The build number after "+" becomes Android's versionCode. Android installs a file
# over the app only if its versionCode is not lower, so it must rise every release.
BUILD_NUMBER="$(sed -n 's/^version: *[0-9.]*+\([0-9][0-9]*\).*/\1/p' pubspec.yaml)"
[ -n "$BUILD_NUMBER" ] || { echo "✗ No build number in pubspec.yaml (expected e.g. 1.0.1+2002)" >&2; exit 1; }

# v1.0.0's movio-arm64.apk was built with --split-per-abi, which made its versionCode
# 2001 (Flutter adds 2000 for arm64). Phones with that file refuse anything lower, so
# every later release needs a build number of at least 2002. Both files now get the
# plain build number, so they can replace each other.
MIN_BUILD=2002

# Download files, named by version (e.g. movio-1.2.0-arm64.apk) so a downloaded file
# says which version it is. The website finds them by pattern: keep the shape in step
# with website/src/lib/app-release.ts.
OUT="build/release-assets"
MAIN_FILE="movio-$APP_VERSION-arm64.apk"
UNIVERSAL_FILE="movio-$APP_VERSION-universal.apk"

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

# Runs one `flutter build apk` and makes sure it really wrote $APK. The old file is
# deleted first: on 3 Dec 2026 a build ended without writing a new APK and the
# script copied a leftover 1.1.0 file as the 1.2.0 universal download (caught only
# by the versionCode check at the end).
flutter_build_apk() {
  rm -f "$APK"
  flutter build apk --release "$@"
  [ -f "$APK" ] || die "flutter build finished but wrote no $APK. Scroll up for Gradle's error."
}

# Gradle keeps a background process holding a few GB of RAM after a build.
stop_gradle() { (cd android && ./gradlew --stop >/dev/null 2>&1) || true; }

build_apk() {
  command -v flutter >/dev/null || die "flutter is not on PATH."

  # Warn only: the app can be built while the backend is down.
  local health="${API_URL%/api/v1}/health"
  curl -fsS -m 10 "$health" >/dev/null 2>&1 || echo "! $health did not answer - building anyway."

  echo "Building release APK $APP_VERSION for $API_URL"
  trap stop_gradle EXIT # runs even if the build fails or you press Ctrl+C

  # Phones are ARM; skipping x86_64 (emulators) makes the build quicker and smaller.
  flutter_build_apk \
    --target-platform android-arm,android-arm64 \
    --dart-define="API_BASE_URL=$API_URL" \
    --dart-define="APP_VERSION=$APP_VERSION"
}

# Builds both download files, then publishes them as GitHub Release v<version>.
#   movio-<version>-arm64.apk      64-bit ARM only: most phones, less than half the size
#   movio-<version>-universal.apk  32- and 64-bit ARM: the fallback for older phones
publish_release() {
  local tag="v$APP_VERSION"
  command -v gh >/dev/null || die "gh (GitHub CLI) is not on PATH."
  gh auth status >/dev/null 2>&1 || die "Not signed in to GitHub. Run: gh auth login"
  # Everyone who downloads this build talks to API_URL: never a laptop address.
  [[ "$API_URL" == https://* ]] || die "Refusing to publish a build for $API_URL (not https)."
  # A debug-signed APK can't be updated later by a properly signed one.
  [ -f android/key.properties ] || die "android/key.properties is missing, so the APK would be
  signed with the DEBUG key. Set up the release key first (mobile/README.md)."
  if gh release view "$tag" >/dev/null 2>&1; then
    die "Release $tag already exists. Raise 'version:' in pubspec.yaml (e.g. 1.0.1+$MIN_BUILD), then run this again."
  fi
  # The build number must be higher than the last release's, or phones that have it
  # won't take the update ("App not installed").
  local last last_build
  git fetch -q --tags origin 2>/dev/null || true
  last="$(gh release view --json tagName -q .tagName 2>/dev/null || true)"
  if [ -n "$last" ]; then
    last_build="$(git show "$last:mobile/pubspec.yaml" 2>/dev/null | sed -n 's/^version: *[0-9.]*+\([0-9][0-9]*\).*/\1/p')"
    [ -z "$last_build" ] || [ "$BUILD_NUMBER" -gt "$last_build" ] \
      || die "Build number $BUILD_NUMBER is not higher than $last's ($last_build). Raise the number after '+' in pubspec.yaml."
  fi
  [ "$BUILD_NUMBER" -ge "$MIN_BUILD" ] \
    || die "Build number $BUILD_NUMBER is too low: it must be at least $MIN_BUILD (see MIN_BUILD in this script). Use e.g. $APP_VERSION+$MIN_BUILD."
  # The tag is made on GitHub's main branch, so say if this build isn't what's pushed there.
  git fetch -q origin main 2>/dev/null || true
  if [ -n "$(git status --porcelain -- .)" ] || [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main 2>/dev/null)" ]; then
    echo "! This checkout has changes that aren't on GitHub's main branch. The release tag will"
    echo "  point at GitHub's main, not at exactly what you're building."
  fi

  build_apk
  rm -rf "$OUT" && mkdir -p "$OUT" # no files from an earlier version
  cp "$APK" "$OUT/$UNIVERSAL_FILE"

  # Not --split-per-abi: that would add 2000 to this file's versionCode, and then
  # phones with it would refuse the universal file of a later release.
  echo "Building the smaller 64-bit file"
  flutter_build_apk \
    --target-platform android-arm64 \
    --dart-define="API_BASE_URL=$API_URL" \
    --dart-define="APP_VERSION=$APP_VERSION"
  cp "$APK" "$OUT/$MAIN_FILE"
  check_version_codes

  local sums notes
  sums="$(cd "$OUT" && sha256sum "$MAIN_FILE" "$UNIVERSAL_FILE")"
  notes="MovIO $APP_VERSION for Android.

**Download and install:** https://movioapp.vercel.app/download

| File | For |
| --- | --- |
| \`$MAIN_FILE\` | Most phones (smaller download) |
| \`$UNIVERSAL_FILE\` | Older phones, or if the first one says \"App not installed\" |

SHA-256 checksums:
\`\`\`
$sums
\`\`\`"

  echo
  ls -lh "$OUT"/*.apk | awk '{ print "  " $5 "  " $NF }'
  echo "$sums" | sed 's/^/  /'
  # On GitHub Actions the human check is the "release" environment's Approve button
  # (.github/workflows/mobile-release.yml), given before this job starts; the
  # workflow says so with RELEASE_APPROVED=yes. Everywhere else: ask.
  if [ "${RELEASE_APPROVED:-}" = "yes" ] && [ "${GITHUB_ACTIONS:-}" = "true" ]; then
    echo "Approved in GitHub Actions: publishing $tag."
  else
    read -r -p "Publish $tag to GitHub (public download)? [y/N] " answer
    [[ "$answer" =~ ^[Yy]$ ]] || die "Not published. The files are in $OUT."
  fi

  gh release create "$tag" "$OUT/$MAIN_FILE" "$OUT/$UNIVERSAL_FILE" \
    --title "MovIO $APP_VERSION for Android" --notes "$notes" --latest
  echo "✓ Published $tag. The website's download button now serves it."
}

# Both download files must carry versionCode = BUILD_NUMBER. Checked with aapt2 from
# the Android SDK; skipped with a warning if it can't be found.
check_version_codes() {
  local aapt2 f code
  aapt2="$(ls -d "${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/android-sdk}}"/build-tools/*/aapt2 2>/dev/null | sort -V | tail -1 || true)"
  if [ -z "$aapt2" ] && [ "${GITHUB_ACTIONS:-}" = "true" ]; then
    die "aapt2 not found on the build machine: refusing to publish unchecked files."
  fi
  if [ -z "$aapt2" ]; then
    echo "! aapt2 not found (set ANDROID_HOME): the files' versionCode was not checked."
    return
  fi
  for f in "$OUT/$MAIN_FILE" "$OUT/$UNIVERSAL_FILE"; do
    code="$("$aapt2" dump badging "$f" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" | head -1)"
    [ "$code" = "$BUILD_NUMBER" ] || die "$(basename "$f") has versionCode '$code', expected $BUILD_NUMBER. Not published."
  done
  echo "✓ Both files: version $APP_VERSION, versionCode $BUILD_NUMBER"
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
  publish) publish_release ;;
  all)
    # Check the phone first, so you can fix it while the build runs.
    (find_phone >/dev/null) || echo "! The build will continue; fix the phone before it finishes."
    build_apk
    install_apk
    ;;
  *) die "Unknown command '$1'. Use: build, install, phone, publish (or nothing for build + install)." ;;
esac

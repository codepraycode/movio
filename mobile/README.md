# MovIO student app

The MovIO app for students and staff: see shuttles live, manage Transit Credit, and keep track of trips.

**Flutter · Android · `flutter_map` (OpenStreetMap) · Socket.io · `flutter_secure_storage`**

## Features

- **Live map:** every vehicle on a trip, coloured by how fresh its position is. Follow a vehicle, search the vehicle list, find your own position, and get told when you're off campus. Drivers and transport staff also see route lines.
- **Wallet:** Transit Credit balance and history. *Add Transit Credit* opens the website's secure Paystack top-up and returns to the app.
- **My trips:** boarding history.
- **Complaints, routes, profile, help, legal pages.**
- **Tap-to-board setup:** checks the phone's NFC and card emulation; if it can tap, **Link this phone** ties it to your account (a token the phone gives the reader, `MovioHceService.kt`). The reader firmware doesn't read phones yet, so the MovIO card is still how you board. How it works: [docs/TAPPING.md](../docs/TAPPING.md).
- **Update notice:** Profile shows *Update available* when a newer version has been published, and opens the download page.
- **Resilience:** offline banner, session-expiry handling, map tiles cached for 30 days.

## Run on a phone

Needs the Flutter SDK, a physical Android phone with USB debugging, and the [backend](../backend/README.md) running on your laptop.

```bash
flutter pub get
./run.sh                 # finds your laptop's LAN IP and the phone, then runs the app against the local backend
```

Or by hand. The phone can't use `localhost`; use the laptop's LAN IP:

```bash
flutter run --dart-define=API_BASE_URL=http://<laptop-LAN-IP>:4000/api/v1
```

| Build setting | Default | Purpose |
| --- | --- | --- |
| `API_BASE_URL` | a development LAN address | Backend REST base, including `/api/v1` |
| `WEB_BASE_URL` | `https://movioapp.vercel.app` | Website used for top-up |

## Release build

```bash
./release.sh             # build the release APK against the deployed backend and install it on the phone
./release.sh build       # build only
./release.sh publish     # build the download files and publish them as a GitHub Release
```

### Publishing a version for students

People download the app from the website's [`/download`](https://movioapp.vercel.app/download) page, which always serves the newest GitHub Release. To ship a new version:

1. Raise `version:` in `pubspec.yaml` (e.g. `1.0.0+1` → `1.0.1+2002`). The part before `+` is the version people see and the release tag. The number after `+` is Android's `versionCode`: it must go up every time, or Android won't install the update. It must be **at least 2002**: v1.0.0's `movio-arm64.apk` was built with `--split-per-abi`, which gave it versionCode 2001, and phones with it refuse anything lower (`MIN_BUILD` in `release.sh`). Both files now carry the plain build number.
2. Push the code you're releasing to `main`.
3. `./release.sh publish`. It builds `movio-<version>-arm64.apk` (most phones, smaller) and `movio-<version>-universal.apk` (older 32-bit phones), e.g. `movio-1.2.1-arm64.apk`, prints their sizes and SHA-256 checksums, asks for confirmation, and creates release `v<version>` with both files.

It refuses to publish a build for a non-`https` backend, a debug-signed build (no `android/key.properties`), a version that already has a release, or a build number that is not higher than the last release's (or below 2002). After building it reads both files' versionCode with the SDK's `aapt2` and stops if they don't match the build number. Installed apps see the new version on their Profile screen. The version is built into the app by `release.sh` (`--dart-define=APP_VERSION`); `flutter run` builds show "Development build" and never show the notice.

`MOVIO_API_URL=… ./release.sh` targets a different backend. The APK is sideloaded; there is no store listing yet. The application ID is `com.movioapp.app`. Release builds are signed with the key in `android/key.properties` (see *Release signing key* below); without it they fall back to the debug key, which must never be shared (see [docs/internal/MOBILE_PRODUCTION_READINESS.md](../docs/internal/MOBILE_PRODUCTION_READINESS.md)).

### Releasing from GitHub (automatic)

`.github/workflows/mobile-release.yml` does the same as `./release.sh publish`, on GitHub's machines:

1. Every push to `main` that touches `mobile/` runs `flutter analyze` and `flutter test`.
2. If the version in `pubspec.yaml` has **no release yet**, a publish job starts and **waits for your approval** (Actions tab → the run → *Review deployments* → *Approve*). That's the `release` environment's required reviewer: nothing goes public without it.
3. After approval it runs `./release.sh publish` with the release key: the same checks (build number above the last release and at least `MIN_BUILD`, both files' versionCode) and the same file names, then publishes `v<version>`.

So releasing = raise `version:` (both numbers, e.g. `1.2.0+2004` → `1.2.1+2005`), commit, push, approve.

**One-time setup: secrets** (Settings → Environments → `release` → Environment secrets). They are only given to an approved job:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 ~/keys/movio-upload.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | `storePassword` from `android/key.properties` |
| `ANDROID_KEY_PASSWORD` | `keyPassword` from `android/key.properties` |
| `ANDROID_KEY_ALIAS` | `keyAlias` from `android/key.properties` (`movio`) |
| `GOOGLE_SERVICES_JSON_BASE64` | `base64 -w0 android/app/google-services.json` |

Or from this folder with the GitHub CLI (nothing is printed): `base64 -w0 ~/keys/movio-upload.jks | gh secret set ANDROID_KEYSTORE_BASE64 --env release`, and so on.

The keystore on GitHub is a trade-off: anyone who can push workflow changes to this repo could read it. Only the owner can push today; keep it that way, and keep the local backup.

## Release signing key

Android only accepts an update to an installed app if it's signed with the same key, so the key is created once and kept for good.

1. Create the keystore **outside the repository** (it asks for passwords; use a password manager):
   ```bash
   mkdir -p ~/keys && keytool -genkeypair -v -keystore ~/keys/movio-upload.jks \
     -keyalg RSA -keysize 2048 -validity 10000 -alias movio
   ```
2. Create `android/key.properties` (gitignored):
   ```properties
   storePassword=<keystore password>
   keyPassword=<key password>
   keyAlias=movio
   storeFile=/home/<you>/keys/movio-upload.jks
   ```
3. `./release.sh build`. The Gradle warning about the debug key should be gone.
4. **Back up** the `.jks` file and both passwords somewhere off this laptop. If they're lost, existing installs can never be updated.

## Push notifications

Tap results (boarded, already on this trip, no credits) arrive as notifications through Firebase Cloud Messaging (`lib/features/notifications/push_service.dart`). The app registers the phone after sign-in and removes it on sign-out.

- Needs `android/app/google-services.json` from the Firebase console (gitignored; steps in [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md) §4.9). Without it the build prints a Gradle warning and runs with push off.
- With the app open, Android doesn't show the notification; the home screen shows a snackbar and the new balance instead.
- Android 13+ asks "Allow notifications?" once. If the student says no, taps still work; they just aren't told.

## Checks

```bash
flutter analyze
flutter test
```

## Layout

```
lib/
├── main.dart, app.dart     start-up, portrait lock, routing
├── core/                   config, network (API + socket), storage, theme, utils
├── shared/                 shared widgets
└── features/<feature>/     auth, home, tracking (live map), wallet, trips, complaints,
                            routes, profile, nfc, onboarding, splash, support, legal
```

Look and feel: [docs/DESIGN_SYSTEM.md](../docs/DESIGN_SYSTEM.md).

# MovIO API reference

The backend serves a REST API under **`/api/v1`** and live events over **Socket.io** on the same host. TapTrace readers don't use this API; they talk MQTT (see [ARCHITECTURE.md › MQTT contract](ARCHITECTURE.md#mqtt-contract)).

## Conventions

- **Auth:** `Authorization: Bearer <JWT>`, from `POST /auth/login`. Tokens expire (`JWT_EXPIRES_IN`, default 12 h).
- **Access levels used below:**

  | Level | Who |
  | --- | --- |
  | public | No token needed |
  | user | Any signed-in account |
  | driver | Role `driver` |
  | desk | Role `transport_personnel` (transport desk) |
  | admin | An account with the admin flag. Admin routes check the database too, so removing an admin takes effect at once |
  | super | The super admin (the account named by `SUPER_ADMIN_EMAIL`) |

- **Response envelope:** every response has the shape `{ "success": true|false, "message": "…", "data": … }`.
- **Errors:** `400` validation, `401` not signed in, `403` not allowed, `404` not found, `409` conflict (state doesn't allow it), `429` rate limited, `503` database unavailable.
- **Times** are ISO 8601. Reports count days in Africa/Lagos time.

## Health

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/health` (no `/api/v1` prefix) | public | Database check, latency and uptime. Returns `503` if the database is down |

## Accounts

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/register` | public | `{ username, email, password }`. Every account gets a wallet |
| POST | `/auth/login` | public | `{ email, password }` → JWT |
| GET | `/users/me` | user | Your profile |
| PATCH | `/users/me` | user | Set `full_name`, `matric_no`, `phone` (all optional; `""` clears) |
| GET | `/users/me/credentials` | user | Everything that boards on your account: `{card: {uid_hint, linked_at} \| null, phone: {linked, linked_at, token_hint}}`. The card UID is cut to its last 4 characters and the phone token to its 8-character hint; neither is ever returned whole |
| POST / DELETE | `/users/me/push-token` | user | Body `{token}`: this phone's Firebase Cloud Messaging token. POST after sign-in (a token held by another account moves to this one), DELETE on sign-out. Tap results are pushed to every token of the account |
| GET / POST / DELETE | `/users/me/phone` | user | The phone that taps to board (Android HCE): status `{linked, linked_at, token_hint}`; link (returns the `token` once, replaces an older phone); unlink (404 if none). How it works: [TAPPING.md](TAPPING.md#linking-a-phone) |

**Username rules:** 3–30 characters, start with a letter, single `.` or `_` between letters and digits, some names reserved.

## Wallet and top-up

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/wallet` | user | Your balance |
| GET | `/wallet/transactions` | user | Your credit history |
| GET | `/wallet/fare` | public | The fare (₦ per credit) in force |
| POST | `/wallet/topup-cash` | desk | Cash top-up at the transport desk |
| POST | `/wallet/topup-app/initiate` | public | `{ identifier, amount_naira, payer_email }` → Paystack access code. Whole credits only. Rate limited per visitor |
| POST | `/wallet/topup-app/verify` | public | Verifies the payment with Paystack, then credits the account once (idempotent) |

**Identifier lookup:** `@name` matches a username only. Text containing `@` matches an email only. Anything else matches a username or matric number. Two matches give `409`; money is never sent on an ambiguous match. The response shows only a short name, never the account's email.

## Trips, tracking and boarding

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/tracking/active` | user | Active trips with last position, occupancy and `route_id`, then any replays of recorded trips (`replay_of` = when the recorded trip started; `null` for live trips) |
| GET | `/tracking/public/active` | public | Same, without driver names (public website). Replays included unless `REPLAYS_PUBLIC=false` |
| GET | `/routes` | user | Active routes with stops and optional road line |
| GET | `/boarding/my-trips` | user | Your boarding history |
| POST | `/trips/start` | driver | Start a trip (one active trip per vehicle) |
| POST | `/trips/:id/end` | driver | End your trip |
| POST | `/boarding/authenticate` | device key | Legacy HTTP tap endpoint. Same rule as the reader: one boarding per account per trip (`tap_in`, then `already_boarded`; no tap-out). Needs the `x-device-key` header; closed in production unless `DEVICE_API_KEY` is set. The real reader uses MQTT |
| POST | `/tracking/update` | device key | Legacy HTTP location endpoint, same rule |

## Complaints

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/complaints` | user | File a complaint (optionally about a trip) |
| POST | `/complaints/public` | public | Guest complaint or account-deletion request |
| GET / PATCH | `/admin/complaints[/:id]` | admin | List (with the trip's plate, route and time) and update |

## Administration

### Fleet: TapTrace units, vehicles, drivers

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/admin/devices` | admin | All units with `status` (`pending`/`registered`/`removed`), `ready`, `missing`, `online`, `last_seen`, latest `health` |
| POST | `/admin/devices/:id/register` | admin | `{ vehicle_id?, sim_number? }` |
| PATCH / DELETE | `/admin/devices/:id` | admin | Edit, or remove (the row is kept for trip history) |
| POST | `/admin/devices/:id/accept-hardware` | admin | Accept a changed board, modem or SIM |
| POST | `/admin/devices/:id/commands` | admin | Remote check: `{ command, args? }`. `command` is one of `status`, `gps`, `nfc`, `test`, `retune`, `stop`, `restart`. Refused (`409`) when the unit is offline or unregistered, the broker is down, a trip is running (diagnostics), or another diagnostic is active |
| GET | `/admin/devices/:id/commands` | admin | The unit's last 20 commands |
| GET | `/admin/devices/:id/diag?since=<id>` | admin | The unit's console lines, oldest first |
| GET | `/admin/fleet` | admin | Units that are on a trip or ready, with vehicle, driver, trip, position, online |
| GET / POST / PATCH | `/admin/vehicles[/:id]` | admin | Vehicle CRUD (deactivate, no delete), `default_route_id` |
| POST | `/admin/vehicles/:id/assign-driver` | admin | Assign a driver |
| GET | `/admin/users?role=&search=&without_card=1` | admin | Find accounts |
| PATCH | `/admin/users/:id/role` | super | Change a staff role |

### Cards

Cards are linked by reading them on a TapTrace unit. A card must be read **3 separate times** in an open reading session before it can be linked.

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| POST | `/admin/enrol-sessions` | admin | `{ device_id }`: start a 5-minute card-reading session on a registered unit with no trip running |
| GET | `/admin/enrol-sessions/:id` | admin | Cards read so far, tap counts and current owner |
| POST | `/admin/enrol-sessions/:id/stop` · `/extend` | admin | End the session · add 5 minutes |
| GET | `/admin/cards?search=` | admin | Linked cards (first 50) |
| POST | `/admin/cards` | admin | `{ uid, user_id, session_id }`: link. One active card per account, one owner per card |
| POST | `/admin/cards/:id/unlink` | admin | Unlink (history kept) |

### Trips and routes

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/admin/trips` | admin | Trips with vehicle, route, driver, passenger count |
| GET / PATCH | `/admin/trips/:id` | admin | Detail with passengers and complaints; set the route |
| POST | `/admin/trips/:id/end` | admin | End a trip from the dashboard |
| GET / POST / PATCH | `/admin/routes[/:id]` | admin | Routes: origin, destination and stops (label + lat/lng), optional road line `path` (2–500 points) |

### Reports and settings

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/admin/reports/operations?days=N\|all` | admin | Trips, boardings, load by route, vehicle and day |
| GET | `/admin/reports/finance?days=N\|all` | admin | Cash vs app top-ups, credits used, value at the fare recorded |
| GET | `/admin/reports/sustainability?days=N\|all` | admin | Measured trips, distance and boardings; estimates from admin-entered figures |
| GET | `/admin/reports/ridership?groupBy=route\|vehicle\|day` | admin | Older ridership report |
| GET | `/admin/settings` | admin | Fare, repeat-tap window, system status |
| PATCH | `/admin/settings` | super | Change the fare or repeat-tap window |
| PUT | `/admin/settings/sustainability` | admin | Fuel and emission assumptions, with their source |
| GET / POST / DELETE | `/admin/admins[/:id]` | super | List, grant (`{ email }`) or remove admin access |

### Replays of recorded trips

A finished real trip played again on every live map, exactly as recorded (same positions and timing, gaps included), on a loop. Nothing is written to `trips` or `location_updates`; reports leave replays out. Each round has its own trip id (a version-5 UUID; real trips get version 4) and uses the usual `trip:started`, `location:update` and `trip:ended` events. With `REPLAYS_PUBLIC=false` only admins get them.

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/admin/replays` | super | `{public, running, recordable}`: running replays and the last 50 finished real trips with 2+ positions |
| POST | `/admin/replays` | super | `{ trip_id }`: start a replay. 400 = not a finished real trip or fewer than 2 positions; 409 = already playing; 422 = not a UUID |
| POST | `/admin/replays/:id/stop` | super | Stop it (the row is kept with who and when). 404 = not running |

### Simulator (local development only)

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| GET | `/admin/simulator` | admin | Whether the simulator is enabled, plus running simulations |
| POST | `/admin/simulator/trips` · `/trips/:id/end` | admin | Drive a registered unit's vehicle along a route. Only when `SIMULATOR_ENABLED=true` (never in production). Simulated trips are flagged and left out of every report and the public map |

## Socket.io events

Connect to the backend's origin. The dashboard sends its JWT in the handshake (`auth: { token }`).

**Public** (every client, no personal data):

| Event | Payload |
| --- | --- |
| `location:update` | A GPS point for a trip |
| `trip:started` | The trip, in the same shape as `/tracking/active` |
| `trip:ended` | `{ trip_id }` |
| `trip:passengers` | `{ trip_id, passenger_count, action: "tap_in" }`, sent only when a new rider boards (one per account per trip) |

**Admins only** (joined automatically when the token's account is an admin in the database):

| Event | Payload |
| --- | --- |
| `device:health` | `{ device_id, device_code, health, health_at, last_seen, online }` |
| `device:command` | A remote check was sent, changed state or expired |
| `device:diag` | `{ diag_id, device_id, device_code, command_id, line, received_at }` |

**Card reading** (emit `enrol:join <session_id>`; admins only):

| Event | Payload |
| --- | --- |
| `enrol:tap` | `{ session_id, uid, count, linked_to }` |
| `enrol:ended` | `{ session_id, reason: "stopped" \| "expired" \| "trip_started" }` |

Clients treat events as a signal to reload from REST, so a missed event never leaves a screen wrong for long.

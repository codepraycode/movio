# MovIO — Manual Test Plan

Purpose: verify the system against the functional requirements (Ch.3 §3.3.4) and non-functional requirements (Ch.3 §3.3.5), and produce the evidence Chapter 4's "Testing and Evaluation" section needs. Record results honestly — a documented failure you fixed is better evidence of engineering than an unverified claim of success.

**How to use this:** work through each table top to bottom. For each case, record Pass/Fail and any actual measured number (don't estimate). Log any Fail as a bug issue in Linear (`BUG-` prefix) before moving on.

**The simulators are deprecated (1 Dec 2026).** Run new cases with a real TapTrace unit. Rows that name a simulator record how they were run at the time.

---

## 1. Authentication (`BE-2`, `BE-3`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| AUTH-01 | Backend running, DB reachable | POST `/auth/register` with `username`, `email`, `password` | 201, user + wallet created, wallet balance = 0, `role='user'`, `is_admin=false` | See ACC-01 | |
| AUTH-02 | — | POST `/auth/register` with an email already used | 409 conflict, no duplicate row created | | |
| AUTH-03 | — | POST `/auth/register` with extra `role` / `is_admin` fields | 201, both ignored (account is a plain user) | See ACC-02 | |
| AUTH-04 | User from AUTH-01 exists | POST `/auth/login` with correct email/password | 200, valid JWT returned | | |
| AUTH-05 | — | POST `/auth/login` with wrong password | 401, no user data leaked in response | | |
| AUTH-06 | Valid JWT from AUTH-04 | GET `/tracking/active` with `Authorization: Bearer <token>` | 200, list returned | | |
| AUTH-07 | — | GET `/tracking/active` with no Authorization header | 401 | | |
| AUTH-08 | — | GET `/tracking/active` with an expired/tampered token | 401 | | |

## 2. Boarding / NFC Authentication (`BE-4`, `HW-4`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| BOARD-01 | Student with linked credential + wallet balance ≥ 1, active trip exists | POST `/boarding/authenticate` with valid `uid` + `trip_id` | 200, `success: true`, student name returned, wallet decremented by 1, boarding_event row created | | |
| BOARD-02 | Same student, wallet now at 0 | Repeat BOARD-01 | 200, `success: false, reason: insufficient_credits` — boarding NOT recorded | | |
| BOARD-03 | Unregistered/random UID | POST `/boarding/authenticate` with that UID | 200, `success: false, reason: unrecognized_or_inactive_card` | | |
| BOARD-04 | Credential exists but `is_active = false` | Tap that card | Boarding denied, same as BOARD-03 reason | | |
| BOARD-05 | Missing `trip_id` in request | POST `/boarding/authenticate` without `trip_id` | 400 | | |
| BOARD-06 | Real TapTrace device (once `HW-4` is ready) | Physically tap a real MIFARE card on the desk rig | Same success path as BOARD-01, using real hardware instead of the simulator | | |
| BOARD-07 | — | Time BOARD-06 from tap to confirmation display | Record actual ms — target is under 2 seconds (NFR, Ch.3 3.3.5) | | |

## 3. Transit Wallet / Credits

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| WALLET-01 | Student wallet at 0, transport_personnel JWT | POST `/wallet/topup-cash` with `{ user_id, amount: 50 }` | 200, balance increases by 50, `credit_transactions` row logged with `type='topup_cash'` | Balance 0 → 50, transaction row created (`ts-node-dev` + live Supabase, 2026-07-02) | Pass |
| WALLET-02 | — | Query `credit_transactions` for a student | Every boarding deduction and top-up appears, amounts sum correctly to current balance | | |
| WALLET-03 | Student JWT | POST `/wallet/topup-cash` as a student instead of transport_personnel | 403 Forbidden, no balance change | `{"success":false,"message":"Forbidden - insufficient role"}` | Pass |
| WALLET-04 | — | POST `/wallet/topup-cash` with no Authorization header | 401 | `{"success":false,"message":"Missing or malformed Authorization header"}` | Pass |
| WALLET-05 | transport_personnel JWT | POST `/wallet/topup-cash` with a `user_id` that has no wallet | 404 | `{"success":false,"message":"Wallet not found for this user"}` | Pass |
| WALLET-06 | transport_personnel JWT | POST `/wallet/topup-cash` with `amount: -5` | 422, validation error on `amount` | `{"success":false,"message":"Validation failed","errors":[{"field":"amount","constraints":["amount must be a positive number"]}]}` | Pass |

## 4. GPS Tracking (`BE-5`, `HW-3`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| TRACK-01 | Active trip exists | POST `/tracking/update` with valid lat/lng | 201, location_update row created | | |
| TRACK-02 | Dashboard/mobile connected via WebSocket | Trigger TRACK-01 | Connected client receives `location:update` event within ~1s | | |
| TRACK-03 | — | GET `/tracking/active` | Returns the trip with its most recent lat/lng, correct vehicle/route info | | |
| TRACK-04 | Real TapTrace unit on an active trip | Let it run for 2+ minutes | Location updates arrive every ~5s consistently, no crashes | | |
| TRACK-05 | Real TapTrace device (once `HW-3`/`HW-4` ready) | Move the device physically (walk around with it) | Location updates reflect real movement on the dashboard map | | |
| TRACK-06 | — | Time from a real GPS update to it appearing on a connected client's map | Record actual ms — target under 10 seconds (NFR, Ch.3 3.3.5) | | |

## 5. Admin Dashboard (`FE-*`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| DASH-01 | Admin account (§23) | Log into dashboard with correct email/password | Redirected to Fleet Map, JWT + admin name stored, topbar shows full name (or username) | | |
| DASH-01b | Admin account exists | Log in with wrong password | Plain-language error banner shown, no redirect, no token stored | | |
| DASH-01c | Account without `is_admin` | Log in with its correct credentials | Rejected with "This dashboard is for admin accounts only.", no token stored | | |
| DASH-02 | Active trip, last position at most 10 s old | View Fleet Map | Filled green marker with the vehicle's icon and a pulsing ring | | |
| DASH-02b | Active trip, last position 11-30 s old | View Fleet Map, without reloading | The same marker turns white with a solid amber border (Delayed) | | |
| DASH-02c | Active trip, last position over 30 s old, or none | View Fleet Map | White marker with a dashed grey border (Offline) | | |
| DASH-02d | No active trips | View Fleet Map | Campus map still renders; "No active trips right now. Trips appear here once a driver starts one." shown | | |
| DASH-03 | — | Create a new vehicle via the UI | Not built this pass — no backend vehicle-management endpoint exists; nav item shows "Soon" | | N/A |
| DASH-04 | — | Create a new route with stops | Not built this pass — no backend route-management endpoint exists; nav item shows "Soon" | | N/A |
| DASH-05 | Several boarding events exist | View Ridership screen, switch groupBy route/vehicle/day | Table numbers match a manual `COUNT ... GROUP BY` query against `boarding_events` for each grouping; chart bars match the table | | |
| DASH-06 | Complaints exist in each status | View Complaints screen, filter by status tab | Correct subset shown per tab, student name/description/trip/submitted-time all correct | | |
| DASH-06b | Open complaint exists | Change its status via the row dropdown | `PATCH` succeeds, badge updates to new status without a full page reload | | |
| DASH-06c | No complaints match the current filter | View Complaints screen | "No open complaints." shown (plain register, no celebratory copy) | | |
| DASH-07 | — | Log out, try to access dashboard routes directly by URL | Redirected to login, no data leaks in network tab | | |
| DASH-08 | Backend + Supabase both reachable | View the server status card (bottom of the side menu) | "All systems normal", with database latency and the time of the check | | |
| DASH-09 | Backend running, Supabase connection broken/paused | View the server status card | "Partly degraded"; `GET /health` returns 503 | | |
| DASH-10 | Backend not running / unreachable | View the server status card | "Server unreachable" (or "Server is slow to answer" after the 10 s timeout); the check-now button still works | | |
| DASH-11 | Ridership data exists, no fuel figure saved yet | View Sustainability screen | Prompts for a fuel estimate instead of showing a fabricated number; real trip count still shown | | |
| DASH-11b | Admin enters and saves a fuel-per-ride figure | View Sustainability screen | Litres = boardings × saved figure, labelled "Estimate · pending confirmed fuel data"; persists after a page reload (same browser) | | |

## 6. Mobile App (`MOB-*`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| MOB-T01 | App installed on physical Android device | Register with username, email, password | Success, matches backend record | | |
| MOB-T02 | Logged in | View live map | Shows active shuttles, matches dashboard's view of the same data | | |
| MOB-T03 | — | View wallet balance | Matches DB value | | |
| MOB-T04 | Device has NFC hardware | Trigger HCE capability check | Correctly detects NFC availability | | |
| MOB-T05 | Device has no NFC | Trigger HCE capability check | Correctly reports unavailable, doesn't crash | | |
| MOB-T06 | Logged in | Submit a complaint | Appears in admin dashboard's complaint list | | |
| MOB-T07 | Poor/no network | Use the app | Fails gracefully with a clear message, doesn't crash — note honestly in Ch.4 if offline mode isn't fully built, this is acceptable to scope out but must not be silently broken | | |

### 6a. Login / Register screens (`PSD-101` / MOB-2)

Contract rows were verified live via curl against the real backend + Supabase (register→login→409→401→422, and the created `users` + `transit_wallets` rows confirmed in Supabase then cleaned up). On-device UI/navigation rows are pending a run on the physical phone with the backend on the LAN IP.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| MOB-2-01 | Backend reachable, app on device | Register (username, email, password) | 201; app navigates to home; a `users` row **and** a `transit_wallets` row are created | Re-test: the sign-up fields changed on 1 Dec 2026 | |
| MOB-2-02 | Registered | Log out, log back in with the same email/password | Login succeeds, JWT stored, lands on home | Login envelope + token verified live via curl; on-device pending | Pass (contract) |
| MOB-2-03 | Logged in | Kill the app and relaunch | Still authenticated (JWT persisted in secure storage), goes straight to home — no re-login | Pending device run | |
| MOB-2-04 | — | Register with an already-used email or username | Snackbar says which one is taken (409) | Re-test on device; backend verified locally (ACC-03) | |
| MOB-2-05 | — | Login with a wrong password | Clean 401 "Invalid email or password" snackbar, no crash | 401 verified live via curl | Pass (contract) |
| MOB-2-06 | — | Submit register with a bad username / bad email / short (<6) password / different confirm password | Inline field errors shown before any request is sent | Re-test on device; widget tests cover the username and confirm password | |
| MOB-2-07 | Backend down / wrong IP | Attempt login | Friendly "Can't reach the MovIO server…" message, no crash | Network-failure path coded in ApiClient; on-device pending | |

## 7. Non-Functional / Performance (Ch.3 §3.3.5 targets)

| ID | Target (from NFRs) | Measurement method | Actual | Pass/Fail |
|---|---|---|---|---|---|
| PERF-01 | NFC auth completes under 2s | Stopwatch/timestamp from BOARD-07 | | |
| PERF-02 | GPS update visible under 10s | Stopwatch/timestamp from TRACK-06 | | |
| PERF-03 | REST API responds under 3s under normal load | Time 10 sequential requests to `/tracking/active`, note average and max | | |
| PERF-04 | System handles intermittent connectivity | Disconnect wifi mid-request, reconnect, confirm no data corruption/duplicate boarding | | |

## 8. Usability (Ch.3 §3.3.5, SUS ≥ 70 target)

| ID | Steps | Notes |
|---|---|---|
| SUS-01 | Recruit 5-10 participants (classmates, the driver contact, SUG contact if available) | Small-n, state this honestly in Ch.4, same standard as your original survey |
| SUS-02 | Have each complete: register → view live map → (simulate) tap to board → check wallet → submit a complaint | Time each participant, note where they get stuck |
| SUS-03 | Administer the standard 10-item SUS questionnaire immediately after | Compute score per Brooke (1996) scoring method |
| SUS-04 | Collect open-ended feedback | Direct quotes (with permission) strengthen Chapter 4's qualitative section |

## 9. Complaints (`BE-8`, `FE-10`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| COMPLAINT-01 | Student JWT | POST `/complaints` with `{ description }` | 201, row created linked to `student_id`, `status='open'` | `{"success":true,"message":"Complaint submitted",...,"status":"open"}` | Pass |
| COMPLAINT-02 | Student JWT | POST `/complaints` with missing `description` | 422, validation error | `{"field":"description","constraints":[...]}` | Pass |
| COMPLAINT-03 | — | POST `/complaints` with no Authorization header | 401 | `{"message":"Missing or malformed Authorization header"}` | Pass |
| COMPLAINT-04 | Admin JWT, at least one complaint exists | GET `/admin/complaints` | 200, list includes complaint with submitting student's name joined in | Returned complaint with `first_name`/`last_name` populated | Pass |
| COMPLAINT-05 | Same as above | GET `/admin/complaints?status=open` | 200, filtered list, only `open` complaints | Matched | Pass |
| COMPLAINT-06 | Admin JWT | GET `/admin/complaints?status=bogus` | 400, invalid status filter | `{"message":"Invalid status filter. Must be one of: open, under_review, resolved"}` | Pass |
| COMPLAINT-07 | Student JWT | GET `/admin/complaints` as a non-admin | 403 | `{"message":"Forbidden - insufficient role"}` | Pass |
| COMPLAINT-08 | Admin JWT, complaint from COMPLAINT-01 | PATCH `/admin/complaints/:id` with `{ status: "resolved" }` | 200, status updated | `"status":"resolved"` returned | Pass |
| COMPLAINT-09 | Admin JWT | PATCH `/admin/complaints/:id` with a non-existent id | 404 | `{"message":"Complaint not found"}` | Pass |
| COMPLAINT-10 | Admin JWT | PATCH `/admin/complaints/:id` with an invalid `status` value | 422, validation error | `{"field":"status","constraints":[...]}` | Pass |

## 10. Trip Lifecycle (`BE-9`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| TRIP-01 | Driver JWT, vehicle exists, no active trip on it | POST `/trips/start` with `{ vehicle_id, route_id }` | 201, trip created with `status='active'` | `{"success":true,...,"status":"active"}` | Pass |
| TRIP-02 | Trip from TRIP-01 still active | POST `/trips/start` again with the same `vehicle_id` (different driver) | 409, no second trip created | `{"message":"This vehicle already has an active trip"}` | Pass |
| TRIP-03 | Driver JWT | POST `/trips/start` with a non-existent `vehicle_id` | 400 | `{"message":"vehicle_id, route_id, or device_id does not reference an existing record"}` | Pass |
| TRIP-04 | — | POST `/trips/start` with no Authorization header | 401 | `{"message":"Missing or malformed Authorization header"}` | Pass |
| TRIP-05 | Student JWT | POST `/trips/start` as a non-driver | 403 | `{"message":"Forbidden - insufficient role"}` | Pass |
| TRIP-06 | Trip from TRIP-01 active, second driver's JWT | POST `/trips/:id/end` as a driver who didn't start it | 403 | `{"message":"You can only end a trip you started"}` | Pass |
| TRIP-07 | Driver JWT | POST `/trips/:id/end` with a non-existent trip id | 404 | `{"message":"Trip not found"}` | Pass |
| TRIP-08 | Trip from TRIP-01 active, owning driver's JWT | POST `/trips/:id/end` | 200, `status='completed'`, `end_time` set | `"status":"completed","end_time":"2026-07-02T04:24:41.368Z"` | Pass |
| TRIP-09 | Trip from TRIP-08 now completed | POST `/trips/:id/end` again | 409 | `{"message":"Trip is not active"}` | Pass |

## 11. Ridership Report (`BE-7`, `FE-9`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| REPORT-01 | Admin JWT, boarding_events exist | GET `/admin/reports/ridership?groupBy=route` | 200, counts per route match a manual `SELECT COUNT(*) ... GROUP BY route_name` | `[{"route_name":"South Gate to West Gate","boarding_count":3}]`, matched manual query | Pass |
| REPORT-02 | Same as above | GET `/admin/reports/ridership?groupBy=vehicle` | 200, counts per `plate_number` match a manual query | `[{"plate_number":"FUTA-001","boarding_count":3}]`, matched manual query | Pass |
| REPORT-03 | Same as above | GET `/admin/reports/ridership?groupBy=day` | 200, counts per day match a manual query | `[{"day":"2026-07-02","boarding_count":3}]` | Pass |
| REPORT-04 | Admin JWT | GET `/admin/reports/ridership` with no `groupBy` | 200, defaults to route grouping | Same as REPORT-01 | Pass |
| REPORT-05 | Admin JWT | GET `/admin/reports/ridership?groupBy=bogus` | 400 | `{"message":"Invalid groupBy. Must be one of: route, vehicle, day"}` | Pass |
| REPORT-06 | — | GET `/admin/reports/ridership?groupBy=route` with no Authorization header | 401 | `{"message":"Missing or malformed Authorization header"}` | Pass |
| REPORT-07 | Student JWT | GET `/admin/reports/ridership?groupBy=route` as a non-admin | 403 | `{"message":"Forbidden - insufficient role"}` | Pass |

## 12. Route Management (`BE-?`/`FE-7`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| ROUTE-01 | Admin JWT | POST `/admin/routes` with `route_name` + 2 stops | 201, stops round-trip correctly as JSONB | `{"route_id":"c810d5fa...","stops":[{"lat":7.2999,"lng":5.135,"name":"South Gate"},{"lat":7.301,"lng":5.136,"name":"Library"}]}` | Pass |
| ROUTE-02 | Admin JWT | POST `/admin/routes` with only 1 stop | 422, validation error | `{"message":"Validation failed","errors":[{"field":"stops","constraints":["stops must contain at least 2 stops"]}]}` | Pass |
| ROUTE-03 | Admin JWT, routes exist | GET `/admin/routes` | 200, list includes both seeded and newly created routes | Returned 2 routes including the seeded `South Gate to West Gate` | Pass |
| ROUTE-04 | Admin JWT, route from ROUTE-01 | PATCH `/admin/routes/:id` with new `route_name` + 3 stops | 200, name and stops updated | `{"route_name":"South Gate to Library (via Hostel)","stops":[...3 stops...]}` | Pass |
| ROUTE-05 | Same route | PATCH `/admin/routes/:id` with only `{"is_active":false}` | 200, only `is_active` changes, `route_name`/`stops` unchanged | `is_active:false`, name/stops preserved from ROUTE-04 | Pass |
| ROUTE-06 | Admin JWT | PATCH `/admin/routes/:id` for a non-existent route id | 404 | `{"message":"Route not found"}` | Pass |
| ROUTE-07 | — | GET `/admin/routes` with no Authorization header | 401 | `{"message":"Missing or malformed Authorization header"}` | Pass |
| ROUTE-08 | Student JWT | GET `/admin/routes` as a non-admin | 403 | `{"message":"Forbidden - insufficient role"}` | Pass |

## 13. Trip Monitoring (`FE-8`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| TRIPMON-01 | Admin JWT, active trip with no boarding events yet | GET `/admin/trips` | 200, that trip's `passenger_count` is 0 | `"passenger_count":0` | Pass |
| TRIPMON-02 | Same trip, one boarding tap via `POST /boarding/authenticate` | GET `/admin/trips` again | `passenger_count` increases to 1, matches manual `SELECT COUNT(*) FROM boarding_events WHERE trip_id=...` | `"passenger_count":1`, manual count also `1` | Pass |
| TRIPMON-03 | Trip ended via `POST /trips/:id/end` | GET `/admin/trips` | `status` flips from `active` to `completed`, `passenger_count` unchanged | `"status":"completed","passenger_count":1` | Pass |
| TRIPMON-04 | — | GET `/admin/trips` with no Authorization header | 401 | `{"message":"Missing or malformed Authorization header"}` | Pass |
| TRIPMON-05 | Student JWT | GET `/admin/trips` as a non-admin | 403 | `{"message":"Forbidden - insufficient role"}` | Pass |

## 14. Driver Assignment (`FE-11`)

Required the `assigned_driver_id` column on `vehicles`, added by a migration the engineer ran themselves between sessions (confirmed applied this session - `GET /admin/vehicles` now returns the column). All rows below verified live.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| ASSIGN-01 | Admin JWT, at least one driver registered | GET `/admin/users?role=driver` | 200, only `role='driver'` users returned | `[{"first_name":"Dele","last_name":"Driver","role":"driver"}]` | Pass |
| ASSIGN-02 | Admin JWT | GET `/admin/users?role=bogus` | 400 | `{"message":"Invalid role. Must be one of: student, driver, transport_personnel, admin"}` | Pass |
| ASSIGN-03 | Admin JWT, vehicle + driver exist | PATCH `/admin/vehicles/:id/assign-driver` with `{"driver_id":"<driver user_id>"}` | 200, `GET /admin/vehicles` now shows that driver assigned | `{"assigned_driver_id":"1f4c9ff6...","driver_first_name":"Dele","driver_last_name":"Driver"}` | Pass |
| ASSIGN-04 | Same | PATCH `.../assign-driver` with a `driver_id` belonging to a non-driver user | 400 | `{"message":"driver_id must reference a user with role=driver"}` | Pass |
| ASSIGN-05 | Same | PATCH `.../assign-driver` with `{"driver_id":null}` | 200, vehicle shows unassigned | `{"assigned_driver_id":null,"driver_first_name":null,"driver_last_name":null}` | Pass |
| ASSIGN-06 | Same | PATCH `.../assign-driver` for a non-existent vehicle id | 404 | `{"message":"Vehicle not found"}` | Pass |
| ASSIGN-07 | — | GET `/admin/vehicles` with no Authorization header | 401 | `{"message":"Missing or malformed Authorization header"}` | Pass |
| ASSIGN-08 | Student JWT | PATCH `/admin/vehicles/:id/assign-driver` as a non-admin | 403 | `{"message":"Forbidden - insufficient role"}` | Pass |

## 15. Vehicle CRUD (`FE-6`)

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| VEHICLE-01 | Admin JWT | POST `/admin/vehicles` with `{"plate_number":"FUTA-TEST-...","vehicle_type":"tricycle","capacity":4}` | 201, vehicle created with `is_active:true` by default | `{"vehicle_type":"tricycle","capacity":4,"is_active":true}` | Pass |
| VEHICLE-02 | Admin JWT | POST `/admin/vehicles` with `vehicle_type:"spaceship"` | 422, validation rejects any value outside `bus\|cab\|tricycle` | `{"message":"Validation failed","errors":[{"field":"vehicle_type","constraints":["vehicle_type must be one of the following values: bus, cab, tricycle"]}]}` | Pass |
| VEHICLE-03 | Vehicle from VEHICLE-01 exists | POST `/admin/vehicles` again with the same `plate_number` | 409, no duplicate row created | `{"message":"A vehicle with this plate number already exists"}` | Pass |
| VEHICLE-04 | Admin JWT, vehicle from VEHICLE-01 | PATCH `/admin/vehicles/:id` with `{"capacity":6,"vehicle_type":"cab"}` | 200, fields updated, `plate_number`/`is_active` untouched | `{"vehicle_type":"cab","capacity":6,"is_active":true}` | Pass |
| VEHICLE-05 | Same vehicle | PATCH `/admin/vehicles/:id` with `{"is_active":false}` | 200, row **deactivated, not deleted** | `{"is_active":false}`, then confirmed the row still appears in `GET /admin/vehicles` with `is_active:false` | Pass |
| VEHICLE-06 | Admin JWT | PATCH `/admin/vehicles/:id` for a non-existent vehicle id | 404 | `{"message":"Vehicle not found"}` | Pass |
| VEHICLE-07 | — | POST `/admin/vehicles` with no Authorization header | 401 | `{"message":"Missing or malformed Authorization header"}` | Pass |
| VEHICLE-08 | Student JWT | POST `/admin/vehicles` as a non-admin | 403 | `{"message":"Forbidden - insufficient role"}` | Pass |

## 16. Tap-out + Live Socket Broadcasts (`MOB-5` live map groundwork)

The same `POST /boarding/authenticate` endpoint now toggles: if the student has an open boarding session (`alighted_at IS NULL`) on that trip it's a **tap-out** (free, closes the session); otherwise a **tap-in** (deducts 1 credit). Ending a trip closes all still-open sessions in the same statement. Four socket events broadcast live: `location:update` (existing), `trip:started`, `trip:ended`, `trip:passengers`. Backend rows below were verified 2026-07-05 with `yarn simulate:device --auto` + a socket.io-client listener capturing every event with timestamps, and DB cross-checks against live Supabase.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| LIVE-01 | Student aboard (tapped in, not out) | POST `/boarding/authenticate` with the same uid + trip | 200, `action:"tap_out"`, **no credit deducted**, `alighted_at` set on the boarding event | Verified: `boarding_deduction -1` only on tap-in rows; `alighted_at` timestamps confirmed in DB | Pass (old tap-out rule; superseded by §45) |
| LIVE-02 | Student not aboard, balance ≥ 1 | POST `/boarding/authenticate` | 200, `action:"tap_in"`, 1 credit deducted, new boarding event with `alighted_at NULL` | Verified same run | Pass |
| LIVE-03 | Students still aboard | End the trip (REST or simulator exit) | All open sessions closed (`alighted_at` set) in the same statement as the status flip | Verified: 0 open sessions on any active trip after runs; historical NULLs only on completed trips predating the column | Pass |
| LIVE-04 | Socket client connected | Driver starts a trip via `POST /trips/start` | `trip:started` arrives instantly with the full `GET /tracking/active` row shape (location fields null until first ping) | Captured at t=25.1s in listener log, payload shape confirmed | Pass |
| LIVE-05 | Socket client connected, trip active | Simulator streams GPS + taps | `location:update` every ~5s; `trip:passengers` with correct climbing/falling `passenger_count` + `action` + `student_name` on every tap | Captured: count 1→2 on tap-ins, →1 on tap-out, GPS steady at 5s intervals | Pass (old tap-out rule; superseded by §45) |
| LIVE-06 | Socket client connected | Driver ends the trip via `POST /trips/:id/end` | `trip:ended` `{trip_id}` arrives instantly | Captured at t=41.0s in listener log | Pass |
| LIVE-07 | Active trips: aboard-now count; completed: total carried | GET `/tracking/active` + `GET /admin/trips` after tap-outs | Active trip `passenger_count` = students aboard now (excludes alighted); completed trips still show total riders carried | Verified via occupancy subquery + FILTER clause; counts matched taps | Pass (old tap-out rule; superseded by §45) |
| LIVE-08 | App on device, real TapTrace unit | Open the mobile live map, start a trip on the unit | Marker appears when trip starts (no reload), glides with GPS, info-sheet count updates on each tap, marker disappears when trip ends | Pending device run (code analyze/test clean; listeners wired for all four events) | |
| LIVE-09 | **Deprecated** (simulator) | `yarn simulate:device`, use the `tap>` console: number keys tap students in/out, `a` adds a student, `s` shows status, `e` ends trip | Each command behaves as printed in `h`elp; backend decides tap-in vs tap-out automatically | Driven through a real pty (2026-07-05): `1`→tap-in (credit deducted), `s`→shows aboard, `1`→tap-out (no charge), `a`→Sim Student 2 ready, `2`→tap-in, `e`→trip ended via REST with broadcast | Pass |

---

## 17. NFC / HCE Capability Detection (`PSD-104` / MOB-6)

Home's "Board a trip" card routes into the tap-to-board setup flow: an animated capability scan (flutter_nfc_kit for hardware/toggle + a `movio/nfc` MethodChannel in `MainActivity.kt` for the `android.hardware.nfc.hce` system feature). A ready phone finishes setup (flag persisted in secure storage); later taps reopen the screen in status mode. Widget tests cover all four readiness verdicts with injected probes (`test/nfc_setup_screen_test.dart`); on-device rows below need real hardware.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| NFC-01 | Phone **with** NFC, toggle ON | Home → tap "Board a trip" | Scan animation plays, then reports `NFC available — HCE mode supported`, breakdown rows all green, "Finish setup" shown | | |
| NFC-02 | NFC-01 done, "Finish setup" tapped | Return to Home, tap "Board a trip" again | Success snackbar after finish; second open shows **status mode** ("Tap-to-board status", "Done" button) — flag persisted across app restarts | | |
| NFC-03 | Phone with NFC, toggle OFF | Tap "Board a trip" | Reports NFC off (amber), "Turn on NFC" opens system NFC settings | | |
| NFC-04 | From NFC-03, enable NFC in settings | Return to the app (don't touch anything) | Screen re-scans automatically on resume and flips to the ready state | | |
| NFC-05 | Phone **without** NFC | Tap "Board a trip" | Reports `NFC not available — physical card required` gracefully — no crash, "Got it" exits, rest of the app unaffected | | |
| NFC-06 | Any phone | On the result screen, tap "Run the check again" | Scan re-runs and lands on the same (correct) verdict | | |

---

## 18. Mobile Complaint Submission (`PSD-105` / MOB-7 → BE-8)

Home's "Report" tile opens a complaint form: required description, optional trip reference picked from the student's recent boardings (a bottom sheet — never a raw UUID field). Posts to the existing `POST /complaints`. Backend rows verified live 2026-07-06 with curl (sim-student-1 JWT → admin JWT round-trip).

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| MCOMP-01 | Student JWT | POST `/complaints` `{description:"Bus arrived 20 minutes late", trip_id:<real>}` | 201, complaint `open`, trip_id stored | Verified live — complaint `cd4dc97a…` created | Pass |
| MCOMP-02 | MCOMP-01 done, admin JWT | GET `/admin/complaints` (what FE-10's screen reads) | The new complaint appears with student name + trip link | Verified live — present with `Sim Student 1` + trip_id | Pass |
| MCOMP-03 | Student JWT | POST `/complaints` with empty body | 422 validation error, nothing stored | Verified live — 422 | Pass |
| MCOMP-04 | App on device, logged in | Home → Report → describe issue → (optionally) link a recent trip → Send | Success snackbar, screen pops; complaint visible on dashboard Complaints screen | | |
| MCOMP-05 | Device offline | Submit a complaint | Friendly error snackbar, form keeps the typed text, no crash | | |
| MCOMP-06 | Student with no trips / trips fetch fails | Open Report screen | Trip picker simply absent; description-only submission still works | | |

---

## 19. Mobile My Trips + Credit History + Profile

New student-facing reads: `GET /boarding/my-trips` (each boarding with vehicle, driver, route, tap-in/out times — the account of credits spent) and `GET /wallet/transactions` (top-ups in, fares out). Profile screen replaces home's bare logout icon (logout now confirmed via dialog, from Profile). Backend rows verified live 2026-07-06.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| MTRIP-01 | Student JWT with boardings | GET `/boarding/my-trips` | Rows newest-first with plate, vehicle_type, route_name, driver name, boarded_at/alighted_at | Verified live — 35 rows, shape confirmed | Pass |
| MTRIP-02 | No token / admin token | GET `/boarding/my-trips` | 401 / 403 | Verified live — 401, 403 | Pass |
| MTRIP-03 | App on device | Home → My trips | Trip cards match MTRIP-01 data; open boarding on an active trip shows "Aboard"; others show −1 credit | | |
| MWALL-01 | Student JWT with activity | GET `/wallet/transactions` | Rows newest-first; top-ups positive, boarding deductions −1 | Verified live — 47 rows (+5 top-up, −1 fares) | Pass |
| MWALL-02 | App on device | Home → Credit history | Balance header matches `GET /wallet`; list matches MWALL-01; credits green with +, fares neutral | | |
| MPROF-01 | App on device | Home → profile icon | Profile shows name or username, @username, email, full name, matric, phone ("Not added" when empty); links open NFC status, My trips, Credit history, Routes | | |
| MPROF-02 | On Profile | Log out → confirm | Dialog first; on confirm, app unwinds to login screen (not a stale pushed screen); token cleared | | |

---

## 20. Mobile Route Info (`PSD-158` / MOB-8)

New read-only `GET /api/v1/routes` (any authenticated user; active routes only) + a routes screen with expandable stop timelines and an honest "no timetable — see the live map" note (no schedule data exists in the system; none is invented).

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| MROUTE-01 | Routes created via FE-7 exist | GET `/routes` with student JWT | 200; active routes with name + ordered stops JSONB | Verified live — FE-7 seeded route returned with stops | Pass |
| MROUTE-02 | — | GET `/routes` without token | 401 | Verified live | Pass |
| MROUTE-03 | Admin deactivates a route (FE-7 PATCH) | GET `/routes` again | Deactivated route no longer listed (admin GET still shows it) | | |
| MROUTE-04 | App on device | Home → Routes | Route cards expand to a stop timeline (terminals emphasised); live-map hint opens the map | | |

---

## 21. Graceful No-Network + Session Handling (`PSD-159` / MOB-9)

Global connectivity banner (offline notice + "back online" confirmation) wired once via `MaterialApp.builder`, plus an authenticated-401 → clean sign-out path (`ApiClient.onUnauthorized` → `AuthProvider.handleUnauthorized`). Also new production account screens (Terms, Privacy, Help & Support). No profile picture is collected, by design.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| MOB-T07 | App open on device, online | Turn Wi-Fi/data **off** while using any screen | App does not crash/hang; a dark "No internet connection" banner slides down and stays | | |
| MOB-T07b | From MOB-T07 (offline) | Turn connectivity back **on** | Banner switches to green "Back online" briefly, then slides away | | |
| MOB-T07c | Offline | Trigger a data action (pull-to-refresh wallet, open My trips) | Friendly error state ("Can't reach the server…"/"Couldn't load…"), retry works once back online — never a raw crash | | |
| SESS-01 | Logged in; backend JWT expired or revoked | Trigger any authenticated call (refresh home, open trips) | App signs out and returns to login with an "Your session expired. Please sign in again." notice | | |
| SESS-02 | Logged out, at login | Enter a **wrong** password | Shows "invalid credentials" error; does **not** show the session-expired notice and does not loop | | |
| LEGAL-01 | App on device | Profile → Terms of Service / Privacy Policy | Each opens a readable document with a "Last updated" stamp; Privacy states no profile picture is collected | | |
| LEGAL-02 | App on device | Profile → Help & support | FAQ expands; "Report an issue" opens the complaint flow | | |
| LEGAL-03 | At Register screen (before any account) | Tap "Terms of Service" / "Privacy Policy" in the consent line | Each document opens and is readable without signing up; back returns to the form with entries intact | | |
| UX-01 | On Profile | Tap Log out → confirm | The logout button shows an inline spinner ("Logging out…") and can't be re-tapped; app then lands on login | | |
| UX-02 | Anywhere | Push any screen (profile, trips, a document) | Transition is a soft fade + slight rise (seamless), not a heavy full-width slide | | |
| UX-03 | Register screen | Focus First/Last name fields | Placeholder hints ("Enter your first name/last name") visible until typing | | |

Automated (this branch): `test/network_handling_test.dart` — network failure surfaces a friendly `ApiException`; a token-carrying 401 fires `onUnauthorized`; a tokenless (login) 401 does **not**. `flutter analyze` + `flutter test` clean.

---

## 22. Website Phase 2 — Top-up, Guest Complaints, Account Deletion

No-login public web features talking to the real backend. Backend migration in `backend/db/schema.sql` (guest-complaint columns + topup_app unique index) must be applied to Supabase, and `PAYSTACK_SECRET_KEY`/`PAYSTACK_PUBLIC_KEY`/`FARE_NAIRA` set, before these pass. Use Paystack **test-mode** cards.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| WEB-TOP-01 | Backend up, Paystack test keys set; a known account's username, matric or email | `/topup` → enter it, pick 3 credits, enter your own email → Continue | Confirm screen shows "Topping up for <first name>", 3 credits, ₦600 — no balance/matric shown back | | |
| WEB-TOP-02 | From WEB-TOP-01 | Pay with a Paystack **test success** card → wait for verify | Receipt "3 credits added to <first name>'s wallet"; DB shows one `topup_app` row + balance +3 | | |
| WEB-TOP-03 | From WEB-TOP-02 receipt | Re-run verify for the same reference (refresh / retry the verify call) | Wallet is **not** double-credited (idempotency holds); balance unchanged | | |
| WEB-TOP-04 | Backend up | `/topup` → enter an identifier that doesn't exist | Inline "No account found for that username, matric number or email"; nothing charged | | |
| WEB-TOP-05 | Backend up | `/topup` → custom amount below ₦200 | Blocked with the "minimum ₦200 (one credit)" message before any Paystack call | | |
| WEB-TOP-06 | On Paystack popup | Cancel the payment | "Payment cancelled" toast; no credit added; can retry | | |
| WEB-CMP-01 | Backend up (migration applied) | `/complaint` → description only, no email/phone → submit | Blocked client-side: "Add a contact email or phone…" | | |
| WEB-CMP-02 | Backend up | `/complaint` → description + email (or phone) → submit | Success screen; row appears in dashboard Complaints as "Guest — <email/phone>", no crash on null student | | |
| WEB-DEL-01 | Backend up | `/delete-account` → email + confirm checkbox → submit | "Request received"; dashboard Complaints shows it with an "account_deletion" badge and the contact email | | |
| WEB-DEL-02 | Any page | Check the footer on every page | "Delete account" link present and reaches `/delete-account` (Play reviewer reachability) | | |
| WEB-LAND-01 | Site deployed | Load `/` | Live map + Top-up features show a green "Live" badge; NFC/arrivals/analytics show "Coming"; SDG section present; app card is a "Coming soon to Google Play" pre-launch state (no fake badge) | | |

**Status:** all pending — not yet executed (needs the backend migration applied, Paystack test keys, and `yarn install` in `website/` for `@paystack/inline-js`). Backend `tsc`/`build`/`lint`, dashboard `build`, and website `lint` are clean; website `tsc -b` is clean except the expected missing-`@paystack/inline-js` module until installed.

---

## 23. TapTrace Unit Registration

Admin dashboard → **TapTrace Units**. A database created before 1 Dec 2026 needs `backend/db/migrations/2026-12-01_taptrace_registration.sql` first. "Needs firmware" = the unit must publish `status` to flespi (CLAUDE.md §9.2), which the current firmware doesn't.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| TT-01 | Admin; no unit has ever connected | Open the page | "No unit has reached the system yet" | | |
| TT-02 | Needs firmware; unit has its code and token; page open | Switch on a new unit | It appears under "Waiting for registration" with its hardware IDs, without reloading | | |
| TT-03 | A waiting unit; a free vehicle | Register → pick the vehicle, enter the SIM number → Register unit | Moves to "Registered"; the unit receives `registered` | | |
| TT-04 | A vehicle has a registered unit | Open the register form for another unit | That vehicle is disabled and shows which unit it has | | |
| TT-05 | A registered unit | Edit → Vehicle "Not fitted yet" → save | Vehicle cleared | | |
| TT-06 | A registered unit | Remove → confirm | Moves to "Removed", vehicle freed; the unit receives `removed` | | |
| TT-07 | From TT-06, needs firmware | Restart the removed unit | Stays under "Removed" (last seen updates); it is not listed as waiting | | |
| TT-08 | From TT-06 | Register again | Back under "Registered" | | |
| TT-09 | A waiting unit | Remove it | Moves to "Removed" | | |
| TT-10 | Student JWT | `GET`, register and `DELETE` on `/api/v1/admin/devices` | 403 for each | | |
| TT-11 | Needs firmware; a registered unit | Connect it with a different SIM, then **Accept new hardware** | Warning shows saved and new ID; after confirming, the new ID is saved and the warning goes | | |
| TT-12 | Needs firmware; deployed | Restart the backend while a new unit connects | The unit appears once the backend is back | | |

**Status:** manual cases not yet executed on the deployed system or with the real unit. On 1 Dec 2026 the rules passed automated checks against a temporary local Postgres and Mosquitto broker, with a test script publishing the `status` messages (37 API and bridge checks; 11 page checks in headless Chromium).

---

## Summary table (fill in once all sections are done — this table goes straight into Chapter 4)

| Category | Total Cases | Passed | Failed | Notes |
|---|---|---|---|---|
| Authentication | 8 | | | |
| Boarding/NFC | 7 | | | |
| Wallet | 6 | | | |
| Tracking | 6 | | | |
| Dashboard | 7 | | | |
| Mobile | 7 | | | |
| Non-functional | 4 | | | |
| Complaints | 10 | | | |
| Trip Lifecycle | 9 | | | |
| Ridership Report | 7 | | | |
| Route Management | 8 | | | |
| Trip Monitoring | 5 | | | |
| Driver Assignment | 8 | | | |
| Vehicle CRUD | 8 | | | |
| TapTrace Unit Registration | 12 | | | |
| **Total** | **112** | | | |

SUS Score: ___ / 100 (n = ___)

---

## 22. Accounts, profile, input blur and back button (1 Dec 2026)

Sign-up takes username, email and password (typed twice); name, matric number and phone are added from Profile. Admin rights are the `is_admin` flag. Rows marked "local" were run against a throwaway Postgres or in Flutter widget tests, **not** on Supabase, Render or a phone. Older rows above that mention `first_name`/`last_name` or the `student`/`admin` roles record what was true when they were run.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| ACC-01 | Fresh schema | Register with username, email, password | 201; names stored lowercase; empty profile; wallet at 0 | Local, 1 Dec | Pass (local) |
| ACC-02 | — | Register or PATCH profile sending `role` / `is_admin` | Ignored | Local, 1 Dec | Pass (local) |
| ACC-03 | An account exists | Register with the same username or email in another case | 409 naming the field | Local, 1 Dec | Pass (local) |
| ACC-04 | Signed in | `PATCH /users/me` with name, a postgraduate-style matric, phone | Saved; matric uppercased; omitted fields kept; `""` clears | Local, 1 Dec | Pass (local) |
| ACC-05 | Matric used by another account | PATCH the same matric | 409 | Local, 1 Dec | Pass (local) |
| ACC-06 | Normal account | Call each `/admin/*` GET | 403; 200 after `is_admin=true` **and** a new login; wallet and trips still work | Local, 1 Dec | Pass (local) |
| ACC-07 | Old schema with data + survey tables | Run `reset.sql` then `schema.sql` | App tables recreated empty; `survey_responses` and `waitlist` rows kept | Local, 1 Dec | Pass (local) |
| ACC-08 | App on phone | Profile → "Complete your profile" → save | Invitation disappears; values shown; still there after restarting the app | Widget test only | |
| UI-01 | App on phone | Focus any input, touch empty space | Cursor gone, keyboard hides | Widget test only | |
| UI-02 | App on phone | Move from one input to another | Keyboard stays up | Widget test only | |
| UI-03 | Phone, on Login | Press back once, then again within 2 s | First: "Press back again to exit"; second: app closes | Widget test only | |
| UI-04 | Phone, on Register | Press back | Returns to Login, app stays open | Widget test only | |
| UI-05 | Phone, first run | On slide 2 press back; on slide 1 press back twice | Goes to slide 1; then warning, then exit | Widget test covers slide 1 | |
| UI-06 | Phone, on Home | Press back once, then again | Warning, then exit. Also try after logging in without restarting the app | | |

---

## 23. Super admin and admins (1 Dec 2026)

The super admin is the account named by `SUPER_ADMIN_EMAIL`; only they add or remove admins (`docs/DEPLOYMENT.md` §4.8). "Local" means run against a throwaway Postgres, with the dashboard in headless Chromium: **not** on Supabase, Render or Vercel.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| ADM-01 | `SUPER_ADMIN_*` set, account missing | Start the backend | Account and wallet created; log says so; password not logged | Local, 1 Dec | Pass (local) |
| ADM-02 | ADM-01 done | Restart; then restart with a new password | Unchanged; then old password refused and new one works |  | |
| ADM-03 | Missing / short password, taken username, database down | Start the backend | Reason logged; server stays up; no account made |  | |
| ADM-04 | Super admin set | Sign up in the app with that email | 409 | Local, 1 Dec | Pass (local) |
| ADM-05 | Super admin signed in | Dashboard → Admins → add an existing account's email | Listed as Admin; they can sign in | Local, 1 Dec | Pass (local) |
| ADM-06 | — | Add an email with no account; add an admin twice | Clear message each time; nothing changes | Local, 1 Dec | Pass (local) |
| ADM-07 | An admin signed in | Super admin removes them | Their next request is refused (403) | Local, 1 Dec | Pass (local) |
| ADM-08 | A normal admin signed in | Look for Admins; open `/admins`; call `/admin/admins` | No menu item; sent to the start page; 403 | Local, 1 Dec | Pass (local) |
| ADM-09 | — | Try to remove the super admin (API, dashboard, `yarn admin remove`) | Impossible | Local, 1 Dec | Pass (local) |
| ADM-10 | `backend/.env` set | `yarn admin list`, `add`, `remove`, `sync` | Work as described; database name shown without credentials | Local, 1 Dec | Pass (local) |
| ADM-11 | Deployed, `SUPER_ADMIN_*` on Render | Sign in on the live dashboard, add and remove an admin | As ADM-05 and ADM-07 | | |

---

## 24. UI refresh (1 Dec 2026)

One design system across dashboard, website and app (`docs/DESIGN_SYSTEM.md`). "Local" means a throwaway Postgres with headless Chromium, or Flutter widget tests: **not** a phone, Render or Vercel.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| UIR-01 | Local backend with test data | Dashboard: sign in; use the map, vehicles, drivers, routes, units, complaints, reports, sustainability, admins; sign out | Each action does what its button says and server refusals are shown | Local, 1 Dec: 34 browser checks | Pass (local) |
| UIR-02 | 390 px wide window | Open every dashboard page and the menu | No sideways page scroll; menu opens and navigates | Local, 1 Dec | Pass (local) |
| UIR-03 | — | Website pages at 1440 px and 390 px | Layout holds, fonts load, no sideways scroll | Local screenshots, 1 Dec | Pass (local) |
| UIR-04 | Stand-in Supabase | Website survey questions, closed screen, waitlist sign-up | Behave as before | Local, 1 Dec | Pass (local) |
| UIR-05 | Two vehicles on trips | App → Live map; press the frame-all button | Both framed, no error (this used to throw) | Widget test `live_map_test.dart` | Pass (local) |
| UIR-06 | Real TapTrace unit on a trip; dashboard, website and app maps open | Switch the unit off and watch for 40 s | All three show Live, then Delayed after 10 s, then Offline after 30 s | | |
| UIR-07 | New APK on the phone | Check the launcher icon, start-up screen, Home, My trips, Profile, Live map | New icon; white "M" on green at start; nothing clipped or overflowing | Rendered in widget tests only | |
| UIR-08 | Website deployed | Share the site link (or check it at opengraph.xyz) | The new share card appears | | |
| UIR-09 | Paystack test keys; website `/topup` | Go through confirm and success; open `/admin` signed in | Screens match the design and work as before | | |

---

## 25. Usernames and top-up by username (1 Dec 2026)

The website top-up accepts a username (with or without "@"), a matric number or an email. "Local" means run against a throwaway Postgres with Paystack stubbed on the server (no request left the machine), or Flutter widget tests: **not** on Supabase, Render, Vercel, real Paystack or a phone.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| USR-01 | — | Register `Ada_Obi`, then ` ADA_OBI `; send 8 sign-ups at once for one name | Stored lowercase; the repeat is 409; exactly one of the 8 succeeds, no half-made rows | Local, 1 Dec | Pass (local) |
| USR-02 | — | Register too short, starting with a digit or "_", ending in "." or "_", "..", spaces, "@", "/", 31 characters; then `admin`, `movio`, `support`, `taptrace` | 422 each; reserved names say "not available". The super admin is still created as `admin` | Local, 1 Dec | Pass (local) |
| USR-03 | Two accounts | PATCH a matric containing "@", or equal to the other's username; register a username equal to an existing matric | 422 / 409 / 409; matric equal to your own username is allowed | Local, 1 Dec | Pass (local) |
| USR-04 | Account with a matric | Top up by username, `@username`, matric and email, in any case | Same account each time; only a first name comes back; verifying twice credits once | Local, 1 Dec | Pass (local) |
| USR-05 | Row edited in SQL so a matric equals another's email or username | Top up by that email, then by that username | Email: its owner. Username: 409 "more than one account"; `@username` and email still work | Local, 1 Dec | Pass (local) |
| USR-06 | Account with an old-rule username (e.g. `_old.`) | Log in, edit profile, top up | All still work | Local, 1 Dec | Pass (local) |
| USR-07 | Deployed, Paystack test keys | `/topup` on a phone by username, with your own email; pay with a test card | Keyboard doesn't capitalise or correct; Paystack shows **your** email, not the account's; credits arrive | | |
| USR-08 | New APK on the phone | Register with `1ada`, then `a..da` | Inline error before any request | Widget/unit test only | |
| USR-09 | — | Start a top-up with no payer email, a bad one, then a good one; amount below ₦200 for a real and an unknown account | 422 with "Enter a valid email for your receipt"; Paystack only ever receives the payer's email; the small amount gets the same answer for both | Local, 1 Dec | Pass (local) |
| USR-10 | — | From one address: 10 unknown identifiers, then a real one; 60 successful lookups, then one more; 40 unknown at once | 11th is 429 with "Try again in N minutes"; 61st is 429; exactly 10 of the 40 answered; other addresses and payment verification unaffected; payment outages (500) not counted | Local, 1 Dec; window reopening checked on the limiter alone | Pass (local) |
| USR-11 | Website pointed at the local backend, 390 px | Submit without a receipt email, with `a@b`, then a good one | Message shown each time; then the confirm step with the first name; no account email on the page; no sideways scroll | Local headless Chromium, 1 Dec | Pass (local) |
| USR-12 | Deployed | On one network, try 11 unknown identifiers; then try a real one from another network (e.g. phone data) | 11th is refused; the other network works | | |

---

## 26. Admin modules (1 Dec 2026)

Dashboard sidebar is Control Room, Fleet, Analytics, Sustainability, Settings. "Local" means run against a throwaway Postgres and Mosquitto, headless Chromium for the dashboard and website, Paystack stubbed: **not** on Supabase, Render, Vercel, the real reader, real Paystack or a phone. Run `backend/db/migrations/2026-12-01_admin_modules.sql` first on a real database.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| AMOD-01 | Migration run twice | Run `2026-12-01_admin_modules.sql` on the old schema, then again | No error either time; `system_settings` has one row | Local, 1 Dec | Pass (local) |
| AMOD-02 | Admin signed in | Open each old URL (`/trips`, `/vehicles`, `/routes`, `/complaints`, `/ridership`, `/devices`, `/admins`) | Redirects to the matching new module |  | |
| AMOD-03 | Active trip with passengers and a complaint | Control Room → Trips → open the trip | Map, passengers, route, destination and complaint shown; set route and end trip work | | |
| AMOD-04 | Admin | Control Room → Routes → add route; click the map for origin, stops, destination; drag a pin; save | Each point has a label and coordinates; saved route reloads identically; missing label or bad coordinates are refused | Local, 1 Dec | Pass (local) |
| AMOD-05 | — | Pan and zoom out on the dashboard maps | Map stays inside the campus fence like the website and app | Local, 1 Dec | Pass (local) |
| AMOD-06 | Vehicle outside the fence | Open Control Room | Chip "Off campus: <plate>" names it | Local, 1 Dec (wording changed 2 Dec, recheck) |  |
| AMOD-07 | Registered unit and vehicle with a default route | Send TRIP_START from the unit | Trip opens on the default route, driver is the vehicle's driver | Local, 1 Dec (MQTT) | Pass (local) |
| AMOD-08 | Super admin and plain admin | Change a staff role; try as a plain admin; demote an assigned driver | Super admin succeeds; plain admin 403; assigned driver 409 | Local, 1 Dec | Pass (local) |
| AMOD-09 | Super admin | Settings → set the fare to 250 and the repeat-tap window to 60 s | `GET /wallet/fare` returns 250; a repeat tap inside 60 s is ignored; plain admin cannot save | Local, 1 Dec | Pass (local) |
| AMOD-10 | Fare 250, website `/topup` | Enter ₦600 | Page says 2 credits, ₦500 is charged; the amount sent to Paystack is 500 | Local, 1 Dec (Paystack stubbed) | Pass (local) |
| AMOD-11 | Backend stopped | Open `/topup` | Fare error with retry; payment disabled; no guessed amount | Local, 1 Dec | Pass (local) |
| AMOD-12 | Boardings and top-ups on several days | Analytics: switch period (7 / 30 days / all) | Numbers match a manual SQL count; rows with no recorded value are reported as such |  | |
| AMOD-13 | No fuel figures saved | Sustainability | Measured figures shown; fuel and CO₂ blank with a prompt; nothing defaulted |  | |
| AMOD-14 | Dashboard at 390 px | Open all five modules and the dialogs | No sideways page scroll; dialogs scroll inside | Local, 1 Dec | Pass (local) |
| AMOD-15 | Real reader on a trip | Watch Control Room while moving | Marker moves live; passengers appear as cards are tapped | | |
| AMOD-16 | Supabase and Render deployed | Run the migration; open every module; check Settings → System | All load; bridge and Paystack mode show correctly | | |
| AMOD-17 | Admin ends a trip in the dashboard | Press the reader's trip button | Note what the reader does (it is not told; may need two presses) | | |

## 27. Map: your location, coordinates and off-campus notices (2 Dec 2026)

Website `/live`, the app's live map and the dashboard Control Room map. "Local" for the website means the dev server, a stub API (one vehicle on campus, one at 7.2884 N 5.1505 E outside the fence, one with no fix) and headless Chromium with a faked GPS position and permission. "Local" for the app means `flutter test` with a fake phone location. **Not** run: a real phone, real GPS, the dashboard in a browser, the deployed site.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| MAPLOC-01 | Website, location not yet asked | Open `/live` | No permission prompt; no location notice | Local, 2 Dec | Pass (local) |
| MAPLOC-02 | Website, permission denied | Tap the locate button | Notice "Location is turned off" saying what location is used for and how to allow it; dismissible; button asks again | Local, 2 Dec | Pass (local) |
| MAPLOC-03 | Website, allowed, position on campus | Tap locate | Blue dot with accuracy circle; map flies to it; summary says "You're on campus" with coordinates and ± accuracy | Local, 2 Dec | Pass (local) |
| MAPLOC-04 | Website, allowed, position just outside the fence | Tap locate | Notice "You're off campus, about N m from the FUTA map"; no dot; map does not move | Local, 2 Dec | Pass (local) |
| MAPLOC-05 | Website, location on, vehicle selected | Tap a vehicle | Card shows its coordinates and "N m from you" | Local, 2 Dec | Pass (local) |
| MAPLOC-06 | A vehicle reports from outside the fence, another has no fix | Open `/live` | Both are counted; the summary lists it under "Off campus right now:" with its coordinates and says "1 vehicle waiting for a GPS fix" | Local, 2 Dec | Pass (local) |
| MAPLOC-07 | App, permission refused once | Tap locate | Notice with the reason and an "Allow" button that asks again | Local, 2 Dec (fake phone) | Pass (local) |
| MAPLOC-08 | App, "don't ask again" chosen | Tap locate, then "Settings" | Notice "Location is blocked for MovIO"; the button opens the phone's app settings | Local, 2 Dec (fake phone) | Pass (local, opening the real settings page not checked) |
| MAPLOC-09 | App, phone location switch off | Tap locate | Notice "Your phone location is off" | Local, 2 Dec (fake phone) | Pass (local) |
| MAPLOC-10 | App, position outside the fence / on campus | Tap locate | Off: "You're off campus" notice and summary line with coordinates. On: no warning, summary says "You're on campus" | Local, 2 Dec (fake phone) | Pass (local) |
| MAPLOC-11 | App, real phone, outdoors on campus | Tap locate, allow when asked | Dot appears at the right place within a few seconds; follows you as you walk; accuracy circle shrinks as GPS settles | | |
| MAPLOC-12 | App, real phone, already allowed from an earlier run | Open the live map | Dot appears without tapping and without a prompt | | |
| MAPLOC-13 | App, live feed disconnected (airplane mode on, then off) | Tap locate while the "Live tracking disconnected" banner shows | Locate button works (it sits bottom right, clear of the banners) | | |
| MAPLOC-14 | Dashboard, signed in | Control Room → My location (allow, deny, off campus) | Same three outcomes as the website; vehicle tooltip and trip detail show coordinates | | |
| MAPLOC-15 | Real reader outdoors at the field-test spot (7.2884 N, 5.1505 E) | Start a trip, open `/live` and the app | Vehicle is not drawn (off campus: outside the fence) but listed as off campus with its coordinates; dashboard names it | | |

## 28. Device key, passenger broadcast, concurrent taps (2 Dec 2026, plan step B1)

Local means: backend built with `yarn build` and run on a throwaway Postgres (schema.sql loaded), checks made with a throwaway script that calls the HTTP endpoints and listens on a Socket.io client. Not run against Supabase, Render or the real reader.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| DEVKEY-01 | `DEVICE_API_KEY` set | POST `/boarding/authenticate` and POST `/tracking/update` with no `x-device-key` header, then with a wrong key (also a longer wrong one) | 401 each time; no credit charged | Local, 2 Dec: 401 on all four | Pass (local) |
| DEVKEY-02 | `DEVICE_API_KEY` set | Both endpoints with the right `x-device-key` | `/boarding/authenticate` 200 (tap-in), `/tracking/update` 201 | Local, 2 Dec | Pass (local) |
| DEVKEY-03 | `DEVICE_API_KEY` unset, `NODE_ENV` not production | Both endpoints with no header | 200 / 201 (open for local work); start-up log warns | Local, 2 Dec | Pass (local) |
| DEVKEY-04 | `DEVICE_API_KEY` unset, `NODE_ENV=production` | Both endpoints, with no header and with any header | 401 each time; nothing charged; start-up log says they refuse every request | Local, 2 Dec | Pass (local) |
| DEVKEY-05 | Deployed backend, key unset on Render | `curl` POST `/boarding/authenticate` (DEPLOYMENT.md §6) | 401 | | |
| LIVE-10 | Socket client connected, trip active | Student taps in (HTTP endpoint with key) | `trip:passengers` arrives with `trip_id`, `passenger_count`, `action` and **no `student_name`** | Local, 2 Dec: `{"trip_id":…,"passenger_count":1,"action":"tap_in"}` | Pass (local) |
| LIVE-11 | Dashboard, website and app open on an active trip | Tap a card on the real reader | Occupancy count updates on all three (they only read `trip_id` and `passenger_count`) | Not checked: code read only | |
| BOARD-08 | Card with 1 credit, active trip | Send two taps for the same card and trip at the same moment | One of them is tap-in, the other tap-out; exactly one credit charged, one boarding row, balance never below 0 | Local, 2 Dec: `tap_in,tap_out`, balance 1 → 0, 1 charge, 1 row | Pass (local) (old tap-out rule; superseded by §45) |
| BOARD-09 | Card with 5 credits, nobody aboard | Five taps at the same moment | Results alternate in/out, charges equal the tap-ins, at most one open boarding row | Local, 2 Dec: `tap_in,tap_out,tap_in,tap_out,tap_in`, 3 charges, 1 open row. The same test on the old code left 3 open rows for one student (the race this fixes) | Pass (local) (old tap-out rule; superseded by §45) |
| BOARD-10 | Card with 0 credits | Tap | `insufficient_credits`, nothing written | Local, 2 Dec | Pass (local) |

## 29. Unit `config` topic (2 Dec 2026, plan step B2)

Local means: the built backend on a throwaway Postgres, an in-process `aedes` MQTT broker (not flespi, not Mosquitto), a throwaway script playing the reader and the admin over REST. A "late subscriber" is a client that connects after the change and asks for `movio/taptrace/taptrace-01/config`.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| CFG-01 | Unknown unit | It publishes `status` | Row `pending`; a late subscriber gets retained `{"v":1,"status":"waiting","ready":false,"vehicle":null,"loc_s":5}`, 65 bytes | Local, 2 Dec | Pass (local) |
| CFG-02 | Unit waiting | It publishes `TRIP_START` | Ignored, no trip | Local, 2 Dec | Pass (local) |
| CFG-03 | Unit waiting | Admin registers it, no vehicle | Late subscriber gets `registered`, `ready:false`, `vehicle:null` | Local, 2 Dec | Pass (local) |
| CFG-04 | Registered | Admin puts it on a vehicle without a driver | `vehicle` = the plate, `ready:false` | Local, 2 Dec | Pass (local) |
| CFG-05 | CFG-04 | Admin assigns a driver | `ready:true` (no unit message needed) | Local, 2 Dec | Pass (local) |
| CFG-06 | CFG-05 | Unit publishes `TRIP_START`, then `TRIP_END` | Trip opens, then closes | Local, 2 Dec | Pass (local) |
| CFG-07 | Ready unit | Unassign driver / change plate / deactivate vehicle / reactivate | `ready:false` / new plate / `ready:false` / `ready:true` | Local, 2 Dec | Pass (local) |
| CFG-08 | Ready unit | Admin removes it | Late subscriber gets `removed`, `vehicle:null`, `ready:false`; its `TRIP_START` is ignored; calling again with `status` still gives `removed` | Local, 2 Dec | Pass (local) |
| CFG-09 | Removed | Admin registers it again on the vehicle | `registered`, plate, `ready:true` | Local, 2 Dec | Pass (local) |
| CFG-10 | Unit never seen | It only sends a `TAP` record | Row `pending`, retained `waiting` | Local, 2 Dec | Pass (local) |
| CFG-11 | Any | Messages on `config`, `cmd`, `diag` arrive on the bridge's subscription | Ignored; no new rows; API still works; no `/reply` topic is ever published | Local, 2 Dec | Pass (local) |
| CFG-12 | flespi, token rules edited | `scripts/mqtt-check.sh` | All three lines ✓ (reader hears the backend on `config`) | | |
| CFG-13 | Deployed backend, flespi, real reader (firmware 11.1) | Register / remove the unit on the dashboard | The retained `config` is visible to a flespi subscriber (the reader itself doesn't read it yet) | | |

## 30. Device time on records (2 Dec 2026, plan step B3)

Local means: the built backend on a throwaway Postgres, an in-process `aedes` MQTT broker, a throwaway script playing a reader (a registered unit on a vehicle with a driver) and a Socket.io client. `T` = the script's "now" in unix seconds. Firmware 11 sends 7 fields; the 8th field `ts` is what firmware 12 will add (plan F5).

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| TIME-01 | Parser | 7 fields / 8 fields / 8th field junk / 6 or 9 fields | Accepted with `ts` 0 / accepted with `ts` / accepted with `ts` 0 / rejected | Local, 2 Dec | Pass (local) |
| TIME-02 | Time rule | `ts` 0, 10 min ago, 47 h ago, 49 h ago, +1 min, +3 min | Server time, reader time, reader time, server time, reader time, server time | Local, 2 Dec | Pass (local) |
| TIME-03 | Ready unit, a whole trip sent in one burst 10 min late (start T-600, location T-590, taps T-580 / T-575 / T-300 / T-100, location T-50, end T-30) | Send the 8 records at once | Trip start and end at T-600 / T-30; Ada's boarding at T-580 and tap-out at T-100; Bola's at T-300, closed at the trip end; locations at T-590 and T-50; two credit transactions dated T-580 and T-300; each wallet 5 → 4 | Local, 2 Dec | Pass (local) (old tap-out rule; superseded by §45) |
| TIME-04 | TIME-03 | Ada's second tap 5 s after the first (record time) | Ignored as a repeat, not treated as a tap-out | Local, 2 Dec | Pass (local) |
| TIME-05 | TIME-03, trip 2 started at T-20 | Chi taps at T-200 (during trip 1) and at T-25 (between the trips), sent after trip 2 began | T-200: boards trip 1 at T-200, charged. T-25: not charged | Local, 2 Dec | Pass (local) |
| TIME-06 | Live socket | A location 590 s old; one 50 s old; one 2 s old | The 590 s one is stored but not pushed; the other two are pushed | Local, 2 Dec | Pass (local) |
| TIME-07 | Old firmware | `TRIP_START` and `TAP` with 7 fields | Trip starts and the tap boards at server time | Local, 2 Dec | Pass (local) |
| TIME-08 | Bad reader clock | `TRIP_START` with `ts` 3 days old; `TRIP_END` with `ts` 1 h ahead | Both use server time (a warning is logged) | Local, 2 Dec | Pass (local) |
| TIME-09 | Trip started at T-100 | `TRIP_END` with `ts` T-200 | `end_time` is raised to the start time, never earlier | Local, 2 Dec | Pass (local) |
| TIME-10 | Real reader, firmware 12, coverage lost for 5 minutes mid-trip | Tap three cards, reconnect | All three taps arrive with their real times, on the right trip (plan T6) | | |

## 31. TapTrace-first fleet and ready units (2 Dec 2026, plan step B8)

Local means: the built backend on a throwaway Postgres, an in-process `aedes` MQTT broker, a throwaway script playing the reader and the admin over REST, and (FLEET-12 to FLEET-14) the dashboard dev server in headless Chromium against that backend. "Ready" = unit registered + on an **active** vehicle + that vehicle has a driver (`backend/src/features/taptrace/readiness.ts`).

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| FLEET-01 | Rule | Unit waiting / removed / registered with no vehicle / inactive vehicle / vehicle with no driver / all present | Not ready, `missing` empty / same / `["vehicle"]` / `["vehicle"]` / `["driver"]` / ready, `missing` empty | Local, 2 Dec | Pass (local) |
| FLEET-02 | Unit waiting | `GET /admin/devices`; `GET /admin/fleet` without a token and with the admin's | `ready:false`, `missing:[]`; fleet is 401 without a token; the waiting unit is not in the fleet | Local, 2 Dec | Pass (local) |
| FLEET-03 | Registered, no vehicle | Admin registers it; it sends `TRIP_START` | `missing:["vehicle"]`; `config` has `ready:false`; no trip; log "needs a vehicle"; not in fleet | Local, 2 Dec | Pass (local) |
| FLEET-04 | FLEET-03, then put on a vehicle without a driver | `TRIP_START` | `missing:["driver"]`; `config` has the plate and `ready:false`; no trip; log "needs a driver"; not in fleet | Local, 2 Dec | Pass (local) |
| FLEET-05 | FLEET-04, assign the driver | Read the unit, the fleet and `config` | `ready:true`, `missing:[]`; `config` republished with `ready:true` (no unit message needed); fleet lists it as `ready` with unit code, plate, driver name, no trip, no position | Local, 2 Dec | Pass (local) |
| FLEET-06 | Ready unit | `TRIP_START`, then a `LOCATION` | Trip active; fleet shows `on_trip` with the trip id and the position | Local, 2 Dec | Pass (local) |
| FLEET-07 | FLEET-06 | `TRIP_END` | Back to `ready`, no trip id | Local, 2 Dec | Pass (local) |
| FLEET-08 | Ready unit | A trip started outside the reader (`yarn trips start` equivalent, a row in `trips`) | Fleet shows `on_trip` with that trip's id | Local, 2 Dec | Pass (local) |
| FLEET-09 | Ready unit | Admin deactivates its vehicle | `missing:["vehicle"]`; `config` `ready:false`; not in fleet; `TRIP_START` ignored. Reactivating makes it ready again | Local, 2 Dec | Pass (local) |
| FLEET-10 | Ready unit | Admin removes it | `removed`, not ready, `missing:[]`, not in fleet | Local, 2 Dec | Pass (local) |
| FLEET-11 | B1, B2, B3 | Re-run their scripts against the new build | All pass | Local, 2 Dec: B1 (no-key dev mode only), B2, B3 | Pass (local) |
| FLEET-12 | Fleet page, 4 units (ready, ready on a trip, vehicle without driver, no vehicle) + 1 waiting | Open Fleet | Ready units show "Ready for trips"; the third "Needs a driver"; the fourth "Needs a vehicle"; the waiting one is in the waiting list | Local, 2 Dec (text read in headless Chromium) | Pass (local) |
| FLEET-13 | Same data | Control Room → Vehicles tab | Two entries: the ready unit and the one on a trip (code, plate · type, driver, On trip / Ready, position age); filters All / On trip / Ready; the other units are absent; all four tabs fit in the panel | Local, 2 Dec (screenshot) | Pass (local) |
| FLEET-14 | FLEET-13 | Click the "On trip" entry | Opens that trip in the Trips tab | | |
| FLEET-15 | Dashboard open on Vehicles, real reader | Start a trip with the reader's button, then end it | The unit moves Ready → On trip → Ready within one refresh (10 s), faster when the socket event arrives | | |
| FLEET-16 | Deployed | Open Control Room on a phone-width screen | Tabs and the list are usable | | |

## 32. Card enrolment (3 Dec 2026, plan step B7)

Local means: the built backend on a throwaway Postgres (the migration applied to the pre-B7 schema), an in-process `aedes` MQTT broker, a throwaway script playing registered units (one on a vehicle with a driver, one with no vehicle, one still waiting), an admin, a non-admin, and Socket.io clients. "Reading" = an enrolment session. UIDs are the bench cards.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| CARD-01 | Old schema | Run `2026-12-03_card_enrolment.sql` twice; also run `schema.sql` twice on an empty database | No errors; the old `UNIQUE (nfc_uid)` is gone; two partial unique indexes and the two tables exist; the migrated and the fresh database have the same indexes and columns | Local, 3 Dec | Pass (local) |
| CARD-02 | | Start a reading: anonymous / non-admin / junk id / unknown unit / waiting unit | 401 / 403 / 422 / 404 / 409 | Local, 3 Dec | Pass (local) |
| CARD-03 | Registered unit | Start a reading; start again | 201, open, lasts 5 min, 3 taps to confirm; the second call returns the same session | Local, 3 Dec | Pass (local) |
| CARD-04 | Open reading | Anonymous socket, non-admin socket, junk id, unknown session, admin socket emit `enrol:join` | Refused, refused, refused, refused, accepted | Local, 3 Dec | Pass (local) |
| CARD-05 | Admin joined | Unit sends the same card 3 times, another card twice | Live `enrol:tap` per tap with counts 1, 2, 3; `GET` shows 3 and 2; nothing charged, no boarding rows. An anonymous, a non-admin and an admin socket that did **not** join received nothing | Local, 3 Dec | Pass (local) |
| CARD-06 | Unit with no vehicle | Start a reading on it, tap a card | Counted (a unit needs no vehicle to read cards) | Local, 3 Dec | Pass (local) |
| CARD-07 | Card at 2/3, then 3/3 | Link at 2/3; link at 3/3; non-admin; lowercase UID; unknown account | 400 (needs 3 separate taps); 201 with owner and who linked; 403; 422; 404 | Local, 3 Dec | Pass (local) |
| CARD-08 | Card linked to ada | Link it to bola; link a second card to ada | 409 naming `@ada`; 409 "already has an active card" | Local, 3 Dec | Pass (local) |
| CARD-09 | | Tap the linked card during a reading; `GET` the session | Live event and `GET` show `linked_to: ada` | Local, 3 Dec | Pass (local) |
| CARD-10 | | `GET /admin/users?without_card=1` (with and without `search`); plain users list; cards list with a UID search, a name search, as non-admin | ada excluded, bola and chi included; plain list still has ada; list shows 1 card; 403 for non-admin | Local, 3 Dec | Pass (local) |
| CARD-11 | Reading open | `TRIP_START` from the unit | The reading ends (`enrol:ended`, reason `trip_started`) | Local, 3 Dec | Pass (local) |
| CARD-12 | Trip running | Tap the linked card; start a reading; tap an unlinked card | Boards at once (tap_in, 1 credit); start refused 409; unlinked card refused, no boarding | Local, 3 Dec | Pass (local) |
| CARD-13 | | Unlink: non-admin / unknown / ok / again | 403 / 404 / 200 / 409. Row kept with `is_active=false`, `unlinked_at`, `unlinked_by`; boarding history still points at it; gone from the list; the card is refused at the reader | Local, 3 Dec | Pass (local) |
| CARD-14 | After CARD-13 | New reading; link the same UID to bola; give ada another card | Both 201. Two rows for the UID (one inactive); the card now charges bola, not ada | Local, 3 Dec | Pass (local) |
| CARD-15 | Card read 3 times | Two links of it to two accounts at the same moment | Exactly one 201 and one 409; one active owner | Local, 3 Dec | Pass (local) |
| CARD-16 | Reading just started | A tap made 10 min **before** it, arriving now; a tap made now; a `CARD` record | The old one is not counted; the others are | Local, 3 Dec | Pass (local) |
| CARD-17 | Reading open, a trip row started elsewhere | Tap a linked card | A boarding (charged), not counted | Local, 3 Dec | Pass (local) |
| CARD-18 | | Extend; stop; tap, extend and link after the stop | 5 min from now; `enrol:ended` reason `stopped`; not counted, 409, 409 | Local, 3 Dec | Pass (local) |
| CARD-19 | Reading past its time | Tap; `GET` it; start a new one | Not counted; reads as ended and the screen is told `expired`; a new reading starts | Local, 3 Dec | Pass (local) |
| CARD-20 | No reading | A `CARD` record; `GET` a junk session id; `GET` as non-admin | Nothing counted; 404; 403 | Local, 3 Dec | Pass (local) |
| CARD-21 | Dashboard, Fleet > Cards, fake unit | Start a reading; tap 3 times; reload; Link (search "ad"); tap again; Stop; Unlink | Live 1/3, 3/3 without a reload; the same reading and counts after a reload; the card shows in Linked cards with the account; the next tap shows "Linked to @ada"; Ended; unlink removes it, the row stays inactive; no page errors | Local, 3 Dec (headless Chromium) | Pass (local) |
| CARD-22 | Real reader (firmware 11), flespi, deployed | Plan T5c: start reading, tap a new card 3 times about 2 s apart, link it to a test account, ride a trip, then unlink | 1/3 → 2/3 → 3/3 live; the card boards on the next trip; after unlink it is refused | | |
| CARD-23 | Deployed on Render | Keep the Cards page open for 5+ minutes | The live feed stays up, or the page says "Reconnecting…" and keeps counting by polling | | |
| CARD-24 | Phone-width screen | Open Fleet > Cards | Usable | | |

## 33. Unit health and "online" (3 Dec 2026, plan step B5)

Local means: the built backend on a throwaway Postgres (the migration applied to the pre-B5 schema), an in-process `aedes` MQTT broker, a throwaway script playing TapTrace units that publish `health` (QoS 0), an admin, a student, an admin whose database flag was cleared after login, an anonymous client, and headless Chromium on the dashboard. "Online" = heard from in the last 3 minutes, worked out when the API is asked.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| HLTH-01 | Pre-B5 schema | Run `2026-12-03_taptrace_health.sql` twice; run `schema.sql` on an empty database | No errors; `health` and `health_at` exist; the migrated and the fresh database have the same `taptrace_devices` columns | Local, 3 Dec | Pass (local) |
| HLTH-02 | | Parse a full report; one with every field invalid; one with a mix of valid, invalid and unknown fields; `{"csq":0}`; non-JSON, an array, a string, `{}`; `rst` of 25 characters | Full report read; all-invalid gives nothing; only the valid fields kept (unknown ones dropped); partial accepted; the rest give nothing; long `rst` dropped | Local, 3 Dec | Pass (local) |
| HLTH-03 | | `health` is a known topic; `config` and `cmd` still ignored by the bridge (`diag` joined in B6) | As written | Local, 3 Dec | Pass (local) |
| HLTH-04 | Unit never seen before | It publishes `health` first | A `pending` row appears; the report is stored; `GET /admin/devices` returns `health`, `health_at`, `last_seen`, `online:true` | Local, 3 Dec | Pass (local) |
| HLTH-05 | HLTH-04 | An admin socket, an anonymous one, a student's, and an admin-in-token-but-not-in-database socket are connected | Only the admin gets `device:health` (device id and code, report, times, `online`); the other three get nothing | Local, 3 Dec | Pass (local) |
| HLTH-06 | | A second report with other fields | It replaces the first (fields the new one lacks are gone) | Local, 3 Dec | Pass (local) |
| HLTH-07 | | Publish non-JSON, `{"csq":500}` and an oversize payload | Ignored: nothing stored, `health_at` unchanged, no event | Local, 3 Dec | Pass (local) |
| HLTH-08 | | `last_seen` 2 min old; 4 min old; then a new report | Online; offline (the old report is kept); online again | Local, 3 Dec | Pass (local) |
| HLTH-09 | Registered ready unit | `GET /admin/fleet` fresh and with `last_seen` 5 min old | Rows carry `online` and `health_at`; the offline unit is still listed | Local, 3 Dec | Pass (local) |
| HLTH-10 | Unit with a health report that is offline | Start a card reading on it; then send a report and try again | 409 "…is offline…"; then 201 | Local, 3 Dec | Pass (local) |
| HLTH-11 | Firmware 11 unit (never sent health) quiet for 1 hour | Start a card reading | 201 (it is not refused for being quiet) | Local, 3 Dec | Pass (local) |
| HLTH-12 | Removed unit | It sends health | Stays `removed`; the report is stored | Local, 3 Dec | Pass (local) |
| HLTH-13 | B1, B2, B3, B7, B8 | Re-run their scripts against the new build | All pass | Local, 3 Dec (B1 in no-key dev mode only) | Pass (local) |
| HLTH-14 | Dashboard, Fleet, two ready units: one sends health, one is firmware 11 and quiet for 10 min | Open Fleet | Unit 1: "Online" and signal bars with CSQ, "Fix · 9 sats · HDOP 1.2", "590 checks / 10 s", restart reason, uptime. Unit 2: "No health reports" (not "Offline") and "No health report yet" | Local, 3 Dec (headless Chromium) | Pass (local) |
| HLTH-15 | HLTH-14 | The unit publishes a worse report | The page shows it within 2.5 s (the socket, not the 5 s timer): CSQ 4, "No fix", "Stuck (0 checks)", brownouts, mode | Local, 3 Dec (headless Chromium) | Pass (local) |
| HLTH-16 | HLTH-15 | The unit's last contact becomes 4 min old | "Offline" chip; "Offline since <time>. Commands can't reach it. If it has power and stays offline, it needs a workshop check (modem, SIM, data plan, antenna, power)."; the last figures stay | Local, 3 Dec (headless Chromium) | Pass (local) |
| HLTH-17 | HLTH-16 | Control Room > Vehicles; then the unit reports again | The offline unit has an "Offline" chip, the firmware-11 unit has none; a new report clears it without a reload | Local, 3 Dec (headless Chromium) | Pass (local) |
| HLTH-18 | Real reader, firmware 12 | Power it on, wait 2 min, then unplug its power | Online with real signal/GPS/NFC figures within a minute; Offline about 3 min after the unplug | | |
| HLTH-19 | Deployed on Render | Keep Fleet open for 10 min | The live updates keep arriving (long-lived websocket through the proxy), or the 5 s polling keeps the page current | | |
| HLTH-20 | Phone-width screen | Open Fleet | The health row is readable | | |

## 34. Remote checks from the dashboard (3 Dec 2026, plan step B6)

Local means: the built backend on a throwaway Postgres (the migration applied to the pre-B6 schema), an in-process `aedes` MQTT broker, a throwaway script playing a firmware-12 unit that records every `cmd` it receives and answers on `diag` as scripted, an admin, a student, an admin whose database flag was cleared after login, an anonymous client, and headless Chromium on the dashboard. Firmware 12 does not exist yet, so nothing here has met a real unit.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| RC-01 | Pre-B6 schema | Run `2026-12-03_device_commands.sql` twice; run `schema.sql` twice on an empty database | No errors; same columns, indexes and row-level security in both databases | Local, 3 Dec | Pass (local) |
| RC-02 | | Parse diag lines: plain, `ok`, `done`, `err why`, bare `err`, `- ok`, no id, empty, control characters, 11-digit id, 400 characters | Control lines recognised only with an id; `- ok` is plain text; bad lines rejected; long line cut to 300 | Local, 3 Dec | Pass (local) |
| RC-03 | | Send a command as anonymous / student / admin-only-in-token; unknown unit; junk id | 401 / 403 / 403 / 404 / 404 | Local, 3 Dec | Pass (local) |
| RC-04 | Online registered unit | Send `rm`, `enrol`, `status;x`, nothing; `gps` with 3 or `"10"` minutes; `test` with 5 minutes | 422, 422, 422, 422; 422, 422; 400. Nothing sent | Local, 3 Dec | Pass (local) |
| RC-05 | | Send to a pending unit and a removed unit | 409 both | Local, 3 Dec | Pass (local) |
| RC-06 | Registered unit, last heard 4 min ago | Send `status` | 409 "offline"; no row saved; nothing published (never queued) | Local, 3 Dec | Pass (local) |
| RC-07 | Online unit that answers `ok`, a line, `done` | Send `status` | 201 `sent`; the unit received exactly `<id> status`, not retained; the command goes running → done; the line is stored for that command; `last_seen` moves; the admin socket got `sent`, `running`, `done` and the line; the anonymous, student and demoted-admin sockets got nothing | Local, 3 Dec | Pass (local) |
| RC-08 | | `gps` with 10 minutes; then `nfc`; then `status`; then `stop` | `gps` is received as `<id> gps 10` and is running; `nfc` 409; `status` 201 while it runs; `stop` answered `done` also finishes the `gps`; a new diagnostic is accepted after | Local, 3 Dec | Pass (local) |
| RC-09 | Unit answers `<id> err trip running` | Send `retune` | `failed`; "retune failed: trip running" on the console; the slot is free again | Local, 3 Dec | Pass (local) |
| RC-10 | Unit stays silent | Send `nfc` 5; move its time back 61 s; read the list | `expired` with a finish time; the admin socket was told; a new diagnostic is accepted | Local, 3 Dec | Pass (local) |
| RC-11 | Running checks | A running `nfc` 5 at 9 min; a running `gps` 10 at 10 min 30 s; the same `gps` at 12 min with nobody asking | Expired; still running; expired by the 15 s timer on its own | Local, 3 Dec | Pass (local) |
| RC-12 | Trip running on the unit's vehicle | Send `gps`, `nfc`, `test`, `retune`; send `status`; send `restart` answered `ok` | 409 ×4; 201; `restart` is done on its `ok` | Local, 3 Dec | Pass (local) |
| RC-13 | A diagnostic running | Send `restart` (unit says `ok`) | The running diagnostic becomes `expired` (the unit lost its mode) | Local, 3 Dec | Pass (local) |
| RC-14 | | Unit sends `- text`, `999999 text`, no id, a control character; then `<id> done` for an expired command; then diag from a pending and a removed unit | The first two are stored without a command (the second whole); the others dropped; the expired command stays expired; the pending and removed units' lines ignored | Local, 3 Dec | Pass (local) |
| RC-15 | | `?since=<diag_id>`; no `since`; as a student / anonymous; 520 lines sent in a burst | Only newer, oldest first; the latest 200; 403 / 401; exactly 500 kept, the newest | Local, 3 Dec | Pass (local) |
| RC-16 | | A second client subscribes to `cmd` after a command was sent | It receives nothing (not retained) | Local, 3 Dec | Pass (local) |
| RC-17 | Broker stopped | Send `status` | 409 "broker is not reachable"; the command is saved as `failed`, not left `sent` | Local, 3 Dec | Pass (local) |
| RC-18 | B1, B2, B3, B5, B7, B8 | Re-run their scripts against the new build | All pass (B5's topic check updated: `diag` is now a known topic) | Local, 3 Dec (B1 in no-key dev mode only) | Pass (local) |
| RC-19 | Dashboard, Fleet, a firmware-12 fake unit and a firmware-11 one | Open Checks on the first; Check status; GPS check 10 min; Stop | Buttons on; the status line and "Done" appear; GPS shows Running and lines arrive live; while it runs the other diagnostics are off with a reason, Check status and Stop stay on; Stop ends it and the diagnostics come back | Local, 3 Dec (headless Chromium) | Pass (local) |
| RC-20 | RC-19 | Restart then Cancel; Restart then confirm; the unit reports a trip running; the unit goes silent for 5 min | Cancel sends nothing; confirmed restart shows Done; diagnostics off with "only between trips"; every button off with the offline message | Local, 3 Dec (headless Chromium) | Pass (local) |
| RC-21 | RC-19 | Open Checks on the firmware-11 unit | "…runs firmware 11, which doesn't listen for commands"; buttons off | Local, 3 Dec (headless Chromium) | Pass (local) |
| RC-22 | Real reader, firmware 12, flespi | Plan T5b: Check status, GPS check, NFC check (tap a card), Retune, Test, Stop, Restart | Each answers within a few seconds; lines read sensibly; the lights and sounds match; the unit comes back online after the restart | | |
| RC-23 | Real reader | Send a diagnostic while a trip is running | The button is off; if sent anyway the unit answers `err trip running` | | |
| RC-24 | Deployed on Render | Keep a console open for 10 min with a GPS check running | Lines keep arriving (socket), or the 5 s polling keeps the console current | | |
| RC-25 | Phone-width screen | Open Fleet > Checks | The buttons wrap and the console is readable | | |

## 35. Operator console script (3 Dec 2026, plan step B4)

Local means: `scripts/taptrace-console.sh` run against a local `aedes` broker (`MQTT_HOST=localhost MQTT_PORT=1884 MQTT_PROTOCOL=mqtt`, a made-up token), a throwaway script playing a firmware-12 unit that answers every `cmd` on `diag` and has a retained `config`, and the built backend on a throwaway Postgres with that unit registered.

| ID | Precondition | Steps | Expected Result | Actual | Pass/Fail |
|---|---|---|---|---|---|
| CON-01 | | Run with no unit code; with `Bad Code/#` | Usage message and exit 2; refused | Local, 3 Dec | Pass (local) |
| CON-02 | | Run with no token available (empty input) | Exit 1, "The operator token is needed" | Local, 3 Dec | Pass (local) |
| CON-03 | Nothing listening on the port | Run | "Could not subscribe" and exit 1 | Local, 3 Dec | Pass (local) |
| CON-04 | Unit with a retained `config` | Start the console | Connects, prints `config {...}` first, then "Ready." | Local, 3 Dec | Pass (local) |
| CON-05 | | Type `help` | The command list is printed | Local, 3 Dec | Pass (local) |
| CON-06 | | Type `status` | `sent  <id> status` where the id has 9 digits and starts with 9; the unit received exactly `<id> status`; its `ok`, output line and `done` appear as `diag ...` lines | Local, 3 Dec | Pass (local) |
| CON-07 | | Type `gps 5`, then `set loc 30`, then `stop`, `restart` | Sent as `<id+1> gps 5`, `<id+2> set loc 30`, `<id+3> stop`, `<id+4> restart` | Local, 3 Dec | Pass (local) |
| CON-08 | | Type `rm -rf /`, `gps 0`, `gps 61`, `gps abc`, `status now`, `set loc 4`, `set loc 301`, `set speed 5`, `stop; reboot` | Each answered "Not a command I can send"; none reaches the unit | Local, 3 Dec | Pass (local) |
| CON-09 | | Type `quit`; separately end the input (Ctrl-D) after `status` | Exit code 0; with Ctrl-D the late answer is still printed first. No `mqtt_sub` processes remain | Local, 3 Dec | Pass (local) |
| CON-10 | Unit registered in the backend | After CON-06, read `device_diag` and `device_commands` | The unit's answers are stored as plain lines (the `9xxxxxxxx` id kept in the text, no command attached); no command rows exist | Local, 3 Dec | Pass (local) |
| CON-11 | flespi, `movio-operator` token created | `scripts/taptrace-console.sh taptrace-01` from the laptop, token typed hidden | Connects over TLS; the unit's `config` is shown; a command reaches the unit (the unit logs it) and its answers come back | | |
| CON-12 | Same token | Try to send as that token to another topic family (e.g. publish to `.../events`) | Refused by flespi (the token may only publish `cmd`) | | |

## 36. Route lines and live-map experience (3 Dec 2026)

Result column: "Phone" = engineer confirmed on the real phone; "Local" = automated test or throwaway database, no phone.

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| RTL-01 | Old `routes` table without `path` | Run `2026-12-03_route_path.sql` twice | Both runs succeed; old routes have `path` NULL | Local, 3 Dec | Pass (local) |
| RTL-02 | Backend, admin | Create/update a route with `path`; omit it; send `null`; send 1 point, a bad latitude, 501 points | Saved and returned; omitted keeps the line; `null` clears it; the bad ones are rejected; 500 accepted | Local, 3 Dec (model + validation; HTTP layer not curled) | Pass (local) |
| RTL-03 | A running trip on a route | `GET /tracking/active` | Each trip has `route_id` | Local, 3 Dec (queries only) | Pass (local, HTTP not checked) |
| RTL-04 | Dashboard, local backend | Routes → edit → Draw road line; add and drag handles onto the road; Save; reopen | Line follows the road and is still there after reopening | Engineer, 3 Dec | Pass (phone-less, real dashboard) |
| RTL-05 | A route with a line | Drag pin A; reorder or remove a stop; Remove line + Save | Line end follows pin A; the line keeps visiting stops in order; cleared line shows "no road line drawn" | | |
| RTL-06 | A running trip on a route with a line | Control Room → open the trip | Solid line on the map, vehicle moving along it | | |
| RTL-07 | App, driver or transport_personnel account, running trip with a line | Open the live map; tap the vehicle | Faint line per running vehicle; bold line, A/B stop dots and "from → to" for the selected one | Local, 3 Dec (widget test) | Pass (local); phone blank |
| RTL-08 | App, student account | Open the live map | No route line, and no `/routes` request | Local, 3 Dec (widget test, proven to fail with the gate open) | Pass (local); phone blank |
| MAPUX-01 | App | Rotate the phone sideways | App stays portrait | Engineer, 3 Dec | Pass (phone) |
| MAPUX-02 | App | Pinch out; twist; tap the top-right compass | Zooms out to the whole campus (min 14); compass resets north and framing | Engineer, 3 Dec (zoom 16 confirmed; 14 by widget test) | Pass (phone at 16; local at 14) |
| MAPUX-03 | App, airplane mode on/off | Watch the top of the screen | "No internet connection" bar, then "Back online"; status-bar icons white while it shows | Engineer, 3 Dec | Pass (phone) |
| MAPUX-04 | App, locate button, off campus | Tap locate, allow | Blue dot; "You're off campus · X from the campus premises" | Engineer, 3 Dec | Pass (phone, off-campus only) |
| MAPUX-05 | App, 20 real vehicles on campus | Look at the map | Pins (20 px) readable and tappable without hitting neighbours; selected pin ringed in its state colour | Engineer accepted size and ring, 3 Dec (replay, 1 vehicle) | Partial: 20 vehicles not tried |
| MAPUX-06 | App | Bus button → sheet; scroll; search a plate; tap "?" | Pinned header; lazy rows; search from 6 vehicles; nearest first once located; colour key shows ~6 s then hides | Engineer confirmed the sheet (before the lazy/search rewrite); rewrite: widget tests | Pass (local); phone after rewrite blank |
| MAPUX-08 | App | Open the live map; open Profile > Legal & support > Map credits | A small "© OpenStreetMap contributors" line sits at the bottom-left of the map and opens the licence page when tapped; Map credits names OpenStreetMap, the ODbL and the copyright page; Privacy Policy has a "Map pictures" note | Local, 3 Dec (widget tests; the tap opening the browser not checked) | Pass (local); phone blank |
| MAPUX-09 | App on a real phone, online | Open the live map and look around campus; close the app; turn airplane mode on; reopen the map | Areas already seen still show their tiles offline; new areas stay blank with the "Map tiles unavailable" notice; with signal back they load | | |
| MAPUX-07 | App, replay along a route | Tap the vehicle; leave it; drag the map away and wait ~6 s | Camera follows steadily; drag pauses it; it eases back by itself; the centre button returns at once | Engineer accepted, 3 Dec ("make it work") | Pass (phone, smoothness not measured) |

## 37. Dashboard simulator (3 Dec 2026, local testing only)

The backend runs with `SIMULATOR_ENABLED=true`. "Local" = throwaway Postgres (+ Mosquitto for SIM-10) and headless Chromium, 3 Dec.

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| SIM-01 | `trips` without `is_simulated` | Run `2026-12-03_simulated_trips.sql` twice; also a fresh `schema.sql` | Both succeed; column present, default false | Local, 3 Dec | Pass (local) |
| SIM-02 | Simulator off (default) | Dashboard; `POST /admin/simulator/trips` | No Simulator entry in the sidebar; `GET /admin/simulator` says `enabled:false`; POSTs answer 404 | Local, 3 Dec (API only) | Pass (local) |
| SIM-03 | Simulator on; units: registered + vehicle + driver, registered + vehicle without driver, registered without vehicle, pending | Open the unit list; start each; start the ready unit twice; speed 200 | List shows registered units only, the two broken ones disabled with the reason; each refused with a clear message; trip records the unit (trip detail shows it); unit's last seen unchanged | Local, 3 Dec | Pass (local) |
| SIM-04 | Simulator on, route with a road line | Start at 60 km/h; wait 20 s | A position every 5 s along the line (4 steps = 0.33 km); vehicle moves on the Control Room map with a SIM tag and a "Simulated" chip | Local, 3 Dec | Pass (local) |
| SIM-05 | Route with stops only (~157 m) | Start at 60 km/h; wait 30 s | Drives straight between stops, turns at the end and comes back | Local, 3 Dec | Pass (local) |
| SIM-06 | Running simulation | `POST /admin/simulator/trips/:id/tap` | 404: the simulator has no taps (removed 3 Dec; taps are tested on the real reader, §28 and §30) | | |
| SIM-07 | One real trip and two simulated ones with boardings | Analytics, Finance, Sustainability, old ridership report, website `/live` | Only the real trip and its ride counted; public map shows only the real vehicle | Local, 3 Dec | Pass (local) |
| SIM-08 | Running simulation | End it on the Simulator page; end another from the Control Room | Trip completed, passengers alighted; the one ended elsewhere stops within 5 s | Local, 3 Dec | Pass (local) |
| SIM-09 | Running simulation | Stop and restart the backend | At start-up the leftover simulated trip is ended (log line) | Local, 3 Dec | Pass (local) |
| SIM-10 | Real reader path | Registered unit: TRIP_START, TAP, same TAP, unknown TAP, TRIP_END over MQTT | Same results as §30; the reader's trip is not flagged simulated | Earlier version passed locally 3 Dec (Mosquitto); re-run after the merge | |
| SIM-11 | Engineer's local backend on the shared database | Run a simulated trip, watch it on the app | Vehicle moves on the app map (the app has no SIM label yet) | | |

## 38. Fleet tabs and card owner by one tap (3 Dec 2026)

| ID | Where | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| FLT-1 | Dashboard, Fleet | Open Fleet | Tabs TapTrace units (count of waiting units), Vehicles, Drivers; no Cards tab, no linked-cards list | Local, 3 Dec (headless Chromium, stub API) | Pass (local) |
| FLT-2 | TapTrace units | Look at the list with a registered, a waiting, a removed and a registered-without-vehicle unit | All four listed, waiting first; chips Registered / Waiting for setup / Removed, Ready for trips, Needs a vehicle, Hardware changed; last active and firmware per row | Local, 3 Dec | Pass (local) |
| FLT-3 | TapTrace units | Click a row; use the filter chips | (from 3 Dec, later: the row opens the unit's own screen, §40) Removed shows only removed units | Local, 3 Dec | Pass (local; row behaviour replaced, see UNIT-1) |
| FLT-4 | A registered unit's screen, Cards tab (§40) | Read cards; tap a linked card once | Owner's name, @username, linked when and by whom, Unlink | Local, 3 Dec (stub session) | Pass (local) |
| FLT-5 | Same | Tap an unlinked card | "Not linked", n/3, "x more taps to link"; at 3/3 Link to an account | Local, 3 Dec (2/3 shown) | Partly (3/3 and Link not driven) |
| FLT-6 | Same | Unlink a linked card (confirm) | Card shows "Not linked" on the next refresh; the account can be given another card | | |
| FLT-7 | Same | Reload during a reading | The same unit's Cards tab opens with the reading and counts (`?tab=cards&session=…`) | Local, 3 Dec (address kept; reload resume re-checked in UNIT-9) | Pass (local) |
| FLT-8 | Fleet | Open an old link `/fleet?tab=cards` | Opens TapTrace units | Local, 3 Dec | Pass (local) |
| FLT-9 | Vehicles | Look at the list; Add vehicle | Unit code or "No unit", "Needs a driver", usual route, status; filters; Add vehicle only on this tab | Local, 3 Dec | Pass (local) |
| FLT-10 | Drivers | Look at the list; click a plate | Name/@username, email, vehicle, its unit, on a trip; the plate opens the vehicle form | Local, 3 Dec (list only) | Partly |
| FLT-11 | Real backend + taptrace-01 + a real card | FLT-4 with firmware 11 | Owner shown after one physical tap | | |
| FLT-12 | Phone-width screen | Open each tab and a unit's details | Usable | Local, 3 Dec (headless Chromium, 390 px, see §39) | Pass (emulated; a real phone is MOB-13) |

## 39. Dashboard on a phone (3 Dec 2026)

Phone layout = below the `lg` breakpoint (1024 px). From `lg` up nothing changed. Run so far: headless Chromium with touch emulation at 360, 390 and 430 px wide, a stub API and no map tiles (the container can't reach them). **Not run on a real phone.**

| ID | Where | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| MOB-1 | Every page and tab (Control Room x4, trip detail, Fleet x3, Analytics x2, Sustainability, Settings x3) | Open at 360 / 390 / 430 px | No sideways page scroll; nothing cut off at the right edge | Local, 3 Dec (script) | Pass (emulated) |
| MOB-2 | Any page | Look at the bottom of the screen | Bottom bar with Control Room, Fleet, Analytics, Sustainability, Settings; current one highlighted; red counts on Control Room (open complaints) and Settings (deletion requests). No hamburger | Local, 3 Dec | Pass (emulated) |
| MOB-3 | Top bar | Look at it | Logo, Live/Reconnecting, "trips" and "aboard" counts, avatar; nothing clipped | Local, 3 Dec | Pass (emulated) |
| MOB-4 | Avatar | Tap it | Bottom sheet: name, role, server status (refresh works), Close, Log out; Escape or tap outside closes it | Local, 3 Dec (log out itself not pressed) | Partly |
| MOB-5 | Control Room | Open it | Map fills the page; the list is a sheet at half height with all four tabs visible; "all vehicles" button under the zoom buttons | Local, 3 Dec | Pass (emulated) |
| MOB-6 | Sheet handle | Tap it three times | Half -> full -> peek (tabs only) -> half. While at peek the list can't be focused | Local, 3 Dec | Pass (emulated) |
| MOB-7 | Sheet handle | Drag up, drag down, drag a few pixels | Follows the finger; settles on full / peek; a tiny drag returns to half | Local, 3 Dec (mouse as pointer) | Partly: a real finger and fast flicks not tried |
| MOB-8 | Sheet | At peek, tap a tab; at full, tap a trip | Tab raises it to half; picking a trip lowers it to half and the map frames the vehicle above the sheet | Local, 3 Dec (framing seen with a stub trip) | Pass (emulated) |
| MOB-9 | Routes > New route | Start a route; tap the map twice | Sheet drops to peek and says "Tap the map to place: Origin"; after both pins it returns to half; the form and buttons stay reachable | Local, 3 Dec | Pass (emulated) |
| MOB-10 | Fleet > Vehicles, Drivers, Analytics tables | Look at the rows | Each row is a card (title, labelled values, Edit / Deactivate); no clipped columns | Local, 3 Dec | Pass (emulated) |
| MOB-11 | Fleet > TapTrace units | Tap a unit | Opens the unit's own screen (§40) with Overview, Cards, Checks, Details | Local, 3 Dec (replaced the inline expand, see UNIT-10) | Pass (emulated) |
| MOB-12 | Edit vehicle (any dialog) | Open it | Sheet anchored to the bottom edge, full width; Cancel / Save pinned below the scrolling fields; fields 16 px | Local, 3 Dec | Pass (emulated) |
| MOB-13 | Real Android phone, deployed dashboard | Repeat MOB-2 to MOB-12 with a thumb; also rotate, open the keyboard in the route editor, pull down from the top of a list | Comfortable one-handed; no accidental page reload; the keyboard doesn't hide the buttons | | |
| MOB-14 | Laptop (1280 px) | Compare every page with the earlier build | Same layout | Local, 3 Dec (pixel diff against the earlier build: only anti-aliasing noise, max 6/255) | Pass (local) |

## 40. TapTrace unit screen (3 Dec 2026)

Each unit has its own screen, `/fleet/units/<device_id>`, opened from Fleet > TapTrace units. Registered units get four tabs (address `?tab=overview|cards|checks|details`): **Overview** (live figures), **Cards** (who owns a card, link, unlink, find a linked card), **Checks** (remote checks and console) and **Details**. A waiting or removed unit shows Details only. Dashboard only; no backend or SQL change. Run so far: headless Chromium (touch emulation at 360 / 390 / 430 px and a 1280 px desktop), a live stub API with a Socket.io server and a unit that reports every 12 s (the real one reports every 60 s), no map tiles. 75 checks (56 + 19), all passed.

| ID | Where | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| UNIT-1 | Fleet > TapTrace units | Click a unit (phone: tap the card; laptop: click the row or its code) | Opens `/fleet/units/<id>`; "TapTrace units" link goes back; Fleet stays highlighted in the navigation | Local, 3 Dec | Pass (local) |
| UNIT-2 | Overview, signal | Look at the signal card | Four phone-style bars, strength in dBm (`-113 + 2 x CSQ`; 0 shows "<= -113", 31 ">= -51", 99 "Unknown"), a quality word (Excellent / Good / Fair / Poor / No signal) and the raw CSQ | Local, 3 Dec (CSQ 3-30 from the stub; the dBm table is the standard 3GPP one, not checked against a real module) | Pass (local) |
| UNIT-3 | Overview, live | Leave it open while the unit reports | Signal, GPS, card-reader, queue, trip, restart and uptime tiles update without a reload; trend lines appear from the 2nd report and say they cover only the time since the page was opened | Local, 3 Dec: new report on screen 6-7 ms after the stub sent it (Socket.io push) | Pass (local) |
| UNIT-4 | Overview, heartbeat | Watch "Last report" | Bar fills over 60 s and restarts at each report; turns amber at 90 s ("A report is late") | Local, 3 Dec (filling seen; amber state seen on an offline unit) | Pass (local) |
| UNIT-5 | Any unit | Look above the tabs | "Needs attention" items only when something is wrong: offline, needs a vehicle / driver, card reader stuck, no signal, trip running without a GPS fix, brownouts, check mode; a changed board / modem / SIM has its own box with Accept new hardware; nothing shown for a healthy unit | Local, 3 Dec (offline, stuck reader, brownouts, no signal, hardware box seen; "needs a vehicle / driver" and "trip without fix" text not seen) | Partly |
| UNIT-6 | Cards tab | Read cards; tap a linked card once; tap a new card 3 times; Link to an account; unlink a card; use the search | Reading panel with countdown and live badge; a card tile per card, newest first, "Just read" for 4 s; owner (initials, name, @username, linked when and by whom) after one tap; "Not linked", 1/3 to 3/3, Link at 3 taps; after linking or unlinking the tile and the "Linked cards" list both change; the list narrows by UID, username or name and says "No card matches" | Local, 3 Dec (stub session, linking and unlinking through the real dialogs) | Pass (local) |
| UNIT-7 | Cards tab | While the unit is on a trip, or offline | Read cards is off, with the reason shown under the buttons | Local, 3 Dec | Pass (local) |
| UNIT-8 | Checks tab | Check status | Command goes Sent, Running, Done; the unit's lines show in the console | Local, 3 Dec (stub unit; the same component as §34, now on the unit's screen) | Pass (local) |
| UNIT-9 | Address | Open `/fleet?unit=<id>&session=<id>` (the old card-reading link); open an unknown id | Goes to the unit's Cards tab with the same session; unknown id says "Unit not found" | Local, 3 Dec | Pass (local) |
| UNIT-10 | Waiting, removed, firmware 11 and offline units | Open each | Waiting: no tabs, "Set up"; removed: "Register again"; firmware 11 (never sent health): "No health reports yet" with vehicle and trip still shown; offline: figures faded and marked "the unit's last report, Xm ago"; Remove is under Details | Local, 3 Dec | Pass (local) |
| UNIT-11 | 360 / 390 / 430 px and 1280 px | Open every tab of a unit; Fleet list | No sideways scroll; tabs fit; buttons full width where needed; list shows a Signal column on a laptop | Local, 3 Dec (looked at screenshots of Overview, Cards, offline unit) | Pass (emulated) |
| UNIT-15 | Any unit, a problem showing | No GPS fix and no trip; reader stuck (0 checks); trip running without a fix; fix but no location for 2+ min; late report; a check mode running | "Needs attention" item with a **Suggested** button: GPS check 5 min / Retune NFC / Check status / Check status / Check status / Stop the check. One tap sends it, opens Checks, and marks the matching button. A check that cannot run during a trip is not a button: "After the trip: GPS check · 5 min". While a diagnostic is running, no second one is offered. Offline unit: nothing suggested | Local, 3 Dec (stub unit; the first five and offline driven, "late report" and "check mode" not) | Partly |
| UNIT-16 | Unit on a trip, position outside the fence | Look at the header chips, Vehicle and trip, and the Fleet list | "Off campus · 50 m" chip, "Off campus · 50 m from the campus premises" under the last position, "Off campus" chip on the Fleet row; back inside the fence: "On campus", chips gone. Only a unit on a trip has a position | Local, 3 Dec (the 7.2884 N, 5.1505 E field spot from the stub) | Pass (local) |
| UNIT-12 | Real unit, firmware 12 | Open the screen while it reports | Real signal, satellites, HDOP, card checks and queue match what the unit prints; the page follows each report | | Not run: firmware 12 does not exist yet |
| UNIT-13 | Real Android phone, deployed dashboard | UNIT-1 to UNIT-10 with a thumb | Comfortable; the card flow works while tapping a real card on a real unit (needs firmware 11 queueing: taps about 2 s apart) | | Not run |
| UNIT-14 | Socket down (stop the backend's socket or go offline briefly) | Watch the badge | "Refreshing every 5 s" replaces "Live"; the page still updates from its reload | | Not run (the 5 s reload is the same code Fleet used before) |

## 41. App download from the website and update notice (3 Dec 2026)

The Android app is published as a GitHub Release (`mobile/release.sh publish`). The website's `/download` page and landing section serve it; the app's Profile says when a newer release exists.

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| DL-1 | Website, a release with `movio-<version>-arm64.apk` (or the pre-1.2.1 `movio-arm64.apk`) | Open `/download` and the landing page's app section | "Download for Android" with "Version X · N MB"; link to the version for all phones with its size; 4 install steps; release-notes link; landing shows "Android · free", the button and "How to install" | Local, 3 Dec (built site, faked GitHub API) | Pass (local) |
| DL-2 | No release, or the repository still private (GitHub answers 404), or a release without the APK | Same pages | `/download`: "Not available yet" + Join the waitlist; landing: "on the way" and "Coming soon for Android"; no download link | Local, 3 Dec (faked) | Pass (local) |
| DL-3 | GitHub API rate limited (403) or unreachable | Same pages | Download buttons still shown (the files' links don't use the API), without version and size | Local, 3 Dec (faked) | Pass (local) |
| DL-4 | Real release, real Android phone | Tap Download, follow the 4 steps | File downloads, installs after allowing the browser; Play Protect warning, if any, matches the wording on the page; app opens | | Not run (no release yet) |
| DL-5 | Phone with the older version installed | Install the new APK over it | Installs as an update; still signed in | | Not run |
| DL-6 | `release.sh publish` guards | Run with an http backend; without `android/key.properties`; with an existing tag | Refuses each, before building: "not https", "DEBUG key", "already exists" | Local, 3 Dec (first two run; existing-tag not run) | Partly |
| DL-7 | `release.sh publish`, all set up | Run it, answer y | Two APKs built; sizes and SHA-256 printed; asks before publishing; release `v<version>` with both files and the checksums; website button serves it | | Not run |
| UPD-1 | App built by `release.sh` (version 1.0.0), GitHub release v1.1.0 | Open Profile | "Update available · Version 1.1.0 is out (you have 1.0.0)"; tapping opens the website `/download` in the browser | Local, 3 Dec (widget test with faked GitHub; the browser opening not run) | Partly |
| UPD-2 | Up to date, offline, rate limited, or a `flutter run` build | Open Profile | No update card; About › Version shows the version (or "Development build") | Local, 3 Dec (unit and widget tests) | Pass (local) |
| UPD-3 | Real phone, real release | UPD-1 on the phone | Card shows within a second or two of opening Profile; once per app session | | Not run |

## 42. Analytics › Users (3 Dec 2026)

`GET /admin/reports/users?days=N|all` and the dashboard's Analytics › **Users** tab: accounts, new sign-ups, riders, repeat riders, first rides, how far passenger accounts have got (card, top-up, boarding), accounts by kind. "Passenger" = role `user` and not an admin. Simulated trips are left out.

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| USR-A1 | 7 accounts (4 passengers, one created 60 days ago; driver; desk staff; admin), 2 active cards + 1 unlinked, 2 passengers topped up (one without a card), boardings: passenger 1 on 3 days (one 50 days ago), passenger 2 today, passenger 3 only on a simulated trip | Call the report with `days=30` and `days=all` | 30 days: 7 accounts, 3 new, riders 2, came back 1, first rides 1, boardings 4; progress 4 / card 2 / top-up 2 / boarded 2; all: first rides 2, boardings 5; daily series 30 days (all: from the first day with data) | Local, 3 Dec (throwaway Postgres, service called directly) | Pass (local) |
| USR-A2 | Dashboard signed in as admin | Analytics › Users, change the period | Four tiles, two daily charts, Daily figures, progress bars with "N of M (P%)", accounts by kind; the address shows `?tab=users` | | Not run (no browser check) |
| USR-A3 | Non-admin token | `GET /admin/reports/users` | 403 | | Not run (same middleware as the other reports) |

## 43. People page, super admin (3 Dec 2026)

`GET /admin/people/summary` and `GET /admin/people` (super admin only) and the dashboard's **People** page.

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| PPL-1 | Tokens: none, normal user, admin (not super), super admin | Call both endpoints | 401, 403, 403, 200 | Local, 3 Dec (built backend, throwaway Postgres) | Pass (local) |
| PPL-2 | 9 accounts with backdated sign-ups, cards, top-ups, boardings (one only on a simulated trip) | Summary for 7 / 30 / all days | Joined and "before" counts per period; progress counts only passengers who joined in the period; simulated boarding not counted; median days to first ride 1 (30 days) and 30.5 (all) | Local, 3 Dec | Pass (local) |
| PPL-3 | Same data | List with each `kind`, each `stage`, search by name, matric (`csc/`), phone, page 2, bad `kind`/`stage`/`page`/`days`, a quote-and-semicolon search | Right rows and totals; 400 with the allowed values for bad input; the odd search finds nothing and changes nothing | Local, 3 Dec | Pass (local) |
| PPL-4 | Dashboard as super admin, 1280 and 390 px | Open People; All time → Passengers → Never boarded; search "bola" | Tiles, chart, bars, list; "1–3 of 3", then "1–1 of 1"; no sideways overflow; People in the sidebar (wide) and in the account sheet (phone), not in the bottom bar | Local, 3 Dec (headless Chromium) | Pass (local) |
| PPL-5 | Dashboard as a plain admin | Open `/people` | No People in the navigation; notice "Only the super admin can see the people who joined." | Local, 3 Dec | Pass (local) |
| PPL-6 | Deployed, real phone | PPL-4 on the phone | Same | | Not run |

## 44. Link a phone for tap-to-board (HCE) (3 Dec 2026)

`GET/POST/DELETE /users/me/phone`, the bridge accepting a phone token as a tap, the app's tap-to-board screen (`nfc_setup_screen.dart`), `MovioHceService.kt`. How it works: [TAPPING.md](TAPPING.md). Firmware side: `docs/internal/plans/hce-phone-tap.md` (H1–H7).

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| HCE-1 | Two accounts | No token on GET/POST; GET before linking; DELETE with nothing linked | 401, 401; `{linked:false, linked_at:null, token_hint:null}`; 404 | Local, 3 Dec (built backend, throwaway Postgres) | Pass (local) |
| HCE-2 | Same | POST; GET; POST again | 201 with `token` = `P` + 32 hex and `token_hint` = its last 8; GET has no `token`; a new token, the old row kept inactive with `unlinked_at`/`unlinked_by`; one active phone | Local, 3 Dec | Pass (local) |
| HCE-3 | Same | 5 POSTs at once for one account | 1 active phone, 5 rows | Local, 3 Dec | Pass (local) |
| HCE-4 | Account with a card | Link a phone; insert a second active phone by SQL | Card and phone both active; the database refuses the second phone (`uq_nfc_credentials_active_phone_per_user`) | Local, 3 Dec | Pass (local) |
| HCE-5 | Active trip, 3 credits | `/boarding/authenticate` with the old token, the new token; unlink; the token again | refused (`unrecognized_or_inactive_card`); tap-in, 2 credits; refused; the card still active | Local, 3 Dec | Pass (local) |
| HCE-6 | — | `parseRecord` with a card UID, a phone token (7 and 8 fields, TAP and CARD), 31 hex, lowercase, wrong prefix, 33 hex | Accepted, accepted, refused ×4 | Local, 3 Dec | Pass (local) |
| HCE-7 | App widget tests | Not linked → Link; linked elsewhere; unlink the other (lost) phone; status fails → Try again; unlink with confirm; phone without HCE | "Link this phone" is the main action until this phone is linked, then Finish setup + Unlink; the other phone can be unlinked without linking this one; no backend call without HCE | Local, 3 Dec (`flutter test`) | Pass (local) |
| HCE-8 | App unit tests (fake backend + fake channel) | Link; status with matching / other / no phone; sign-out with token, without, offline | Token handed to Android; stale token dropped unless it is the account's; DELETE on sign-out, nothing sent without a token, token forgotten even offline | Local, 3 Dec (`flutter test`) | Pass (local) |
| HCE-9 | Release APK on an NFC phone | Profile/Home → tap-to-board → Link this phone; check Settings › NFC › card emulation lists "MovIO tap-to-board" | Linked card shown; service listed | | Not run |
| HCE-10 | Linked phone + a second phone sending APDUs | Firmware plan H1–H3 | Token + 9000 unlocked; nothing locked; 6985 after unlink; 6A82 on a phone without MovIO | | Not run |
| HCE-11 | Log out on the linked phone; sign in as another account | GET for the first account; H1 again | First account `linked:false`; the phone no longer answers with the old token | | Not run |
| HCE-12 | Firmware 12.2 (`pio run -e fw12_reader -t upload`), real trip | H4 (remote `nfc` check), H5, H6, H7 | `ARRIVE phone P… answered in N ms (SAK 20)`; cards unchanged; tap-in on the right account; one TAP while resting | Compiles (3 Dec) | Not run on the board |
| HCE-13 | Firmware 12.2 | Unlinked phone with MovIO; linked phone during a card-reading session | Red + long beep and `PHONE_NOT_LINKED,…` / `CARD_REFUSED_PHONE,…` on serial; nothing sent | | Not run |

## 45. One boarding per account per trip, trip wins over card reading, push notifications (3 Dec 2026)

Engineer's rules (CLAUDE.md §9.1): a trip is a bucket of riders; any tap during an active trip (real or simulated) by a known account is a boarding; one boarding and one charge per **account** per trip, card and phone alike; no tap-out; any trip start ends the unit's card-reading session; each result is pushed to the account's phones (FCM). Replaces the tap-in/tap-out toggle tested in LIVE-01, LIVE-05, LIVE-07, BOARD-08, BOARD-09, TIME-03. How it works: [TAPPING.md](TAPPING.md#one-boarding-per-trip-and-the-repeat-tap-window).

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| BP-1 | Account with a card, a linked phone and 3 credits; active trip | Tap the card; the card again; the phone; then 100 more taps alternating card and phone | `tap_in` (2 left); `already_boarded`; `already_boarded` (`credential_type` hce_phone); still 1 boarding row, 1 credit transaction, balance 2 | Local, 3 Dec (built backend, throwaway Postgres) | Pass (local) |
| BP-2 | Same account, new trip | 10 card/phone taps at the same moment | Exactly 1 `tap_in`, 9 `already_boarded`; 1 row; balance −1 | Local, 3 Dec | Pass (local) |
| BP-3 | Account with 0 credits; unknown card | Tap each | `insufficient_credits` with the account's id and balance 0; `unrecognized_or_inactive_card` with no account | Local, 3 Dec | Pass (local) |
| BP-4 | Unit with a card-reading session open, no trip | `TAP` (counts); start a **simulated** trip outside the server; `TAP` and `CARD`; read the session; start a session; tap during the trip | Counted; not counted (both); session ended; 409 "A trip is running"; the tap charges | Local, 3 Dec | Pass (local) |
| BP-5 | Unit reading cards | `endSessionsOfVehicle()` (driver app / Simulator trip start) | Session ended, `enrol:ended trip_started` | Local, 3 Dec (function; the two HTTP callers not driven) | Pass (local) |
| BP-6 | Two accounts | Save a token twice; save it for the other account; delete it as the first account | One row; token moves to the second account; first account's delete leaves it | Local, 3 Dec | Pass (local) |
| BP-7 | Fake service-account key (RSA pair), `fetch` stubbed | `notifyBoarding` for `tap_in` with 2 tokens, one answered 404 UNREGISTERED; again; for an unknown card | Wording as TAPPING.md; JWT is RS256, verifies with the public key, scope `firebase.messaging`; `Authorization: Bearer`, `android.priority HIGH`, all `data` values strings; dead token deleted; one access-token request for both sends; nothing for an unknown card | Local, 3 Dec | Pass (local) |
| BP-8 | Built server + Mosquitto, ready unit, session open, broken FCM key | `TRIP_START`, `TAP` card, `TAP` phone, `CARD` second account, same card again | Trip started and session ended; `tap_in`; `already_boarded`; `CARD` charged as `tap_in`; repeat dropped; `FCM send failed` logged, taps unaffected; both wallets 5 → 4, one row each | Local, 3 Dec | Pass (local) |
| BP-9 | App with Firebase installed | `flutter pub get`, `flutter analyze`, `flutter test` (incl. `push_service_test.dart`), `./release.sh build` | No issues; tests pass; Gradle applies `com.google.gms.google-services` 4.6.0 with AGP 9.0.1 | 3 Dec: `flutter analyze` clean, `flutter test` 74 pass (4 new); Gradle build not run | Partly (analyze, tests pass; build not run) |
| BP-10 | Firebase project, `google-services.json`, `FCM_SERVICE_ACCOUNT_JSON` on the backend, migration run; phone signed in, app **closed** | Tap the account's card on a running trip; tap again; tap with 0 credits | Android notifications: "Boarded · <plate>", "Already on this trip", "Not boarded: no credits" | | Not run |
| BP-11 | Same, app **open** on Home | Tap the card | Snackbar with the result and the balance updates without a refresh | | Not run |
| BP-12 | Same phone | Sign out; tap the card | No notification; the token row is gone | | Not run |
| BP-13 | Dashboard, a trip with riders | Open the trip detail and the top bar | Counts read as riders on this trip (nobody "left" until the trip ends) | | Not run; wording to decide |

## 46. Trip replays (4 Dec 2026)

Engineer's decisions (CLAUDE.md §7.5): the super admin replays finished real trips on every map, exactly as recorded and on a loop; the pins look like live ones; selecting one says "Recorded trip"; replays never count as trips, riders or fares. Tested locally on 4 Dec 2026: built backend on a throwaway Postgres (Docker) with a copy of the real trip of 4 Dec, 08:15 (565 positions, read from Supabase without changes), MQTT off; dashboard and website built against it in headless Chromium; app widget tests.

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| RP-1 | Migration | `schema.sql` twice, then `2026-12-04_trip_replays.sql` twice | No errors; one table, partial unique index, RLS on | Local, 4 Dec | Pass (local) |
| RP-2 | Super admin, plain admin, student | `GET /admin/replays`, start and stop as each | 401 without a token; 403 for plain admin and student; 200 for the super admin | Local, 4 Dec | Pass (local) |
| RP-3 | A finished real trip, a simulated trip | `GET /admin/replays`; start with `nope`, the simulated trip, the real trip twice | Only the real trip listed (565 positions, 560 on campus); 422; 400; 201; 409 | Local, 4 Dec | Pass (local) |
| RP-4 | Replay started, socket listening | Watch the first 15 s; `GET /tracking/public/active` and `/tracking/active` | `trip:started` with `replay_of`; no position before the first point; then each recorded point in order, 5004 ms apart for a recorded 5000 ms; public row has no driver name and 0 passengers; nothing written to `trips` or `location_updates` | Local, 4 Dec | Pass (local) |
| RP-5 | Replay running | Restart the backend | Same trip id, resumes at the right place, no second `trip:started` | Local, 4 Dec | Pass (local) |
| RP-6 | A 12 s real trip with 3 points | Replay for 14.5 s | Points in order then from the start; first round `trip:ended`, second round a new trip id | Local, 4 Dec | Pass (local) |
| RP-7 | Replay running | Stop as plain admin, then super admin, then again | 403; 200 + `trip:ended` + gone from the maps; 404; row kept with `ended_at`/`ended_by` | Local, 4 Dec | Pass (local) |
| RP-8 | `REPLAYS_PUBLIC=false` | Public endpoint, student, admin; anonymous and admin sockets | None; none; admin sees it; anonymous socket gets no replay events, admin socket does | Local, 4 Dec | Pass (local) |
| RP-9 | Dashboard, super admin | Replays page; Control Room; click the replayed vehicle | Running replay and recorded trips (with off-campus count); top bar and Trips tab count 0 trips; panel "Replay of a recorded trip · Recorded trip · 4 Dec, 08:15", no failed trip load, camera on the vehicle; no sideways overflow at 390 px | Local, 4 Dec (headless Chromium) | Pass (local) |
| RP-10 | Dashboard, plain admin | Open `/replays` | Notice "Only the super admin…"; no Replays in the sidebar | Local, 4 Dec | Pass (local) |
| RP-11 | Website `/live` | Click the replayed vehicle | "Recorded trip · 4 Dec, 08:15"; no "On board" or live status | Local, 4 Dec (headless Chromium) | Pass (local) |
| RP-12 | App | `flutter test` (2 new in `live_map_test.dart`) | Replay sheet: "Recorded trip · Thu 4 Dec · 8:15 AM", no seats or live status; a live trip still shows them | 4 Dec: `flutter analyze` clean, 84 tests pass | Pass (tests) |
| RP-13 | Deployed backend, Supabase migration run, a real phone | Start a replay; watch the app and the website on a phone | Vehicle moves like a live one; sheet says Recorded trip; Render restart keeps it playing | | Not run |

## 47. TapTrace Checks tab: state, grouped checks, server-style console (6 Dec 2026)

Dashboard only (no backend, SQL or firmware change). Fleet › a unit › **Checks** now has: a state strip (online, what the unit is doing, progress of a running check), the checks grouped Look / Diagnose / Control with the reason a check is off written under it, a Recent checks list, and a console that looks like a server log (time, check number, level tag, text; day separators; filters, search, follow, copy, download, clear). The backend does not store the unit's `ok` / `done` as lines, so the console adds "sent" and "finished" rows made from each command's state. Tested locally on 6 Dec 2026 in headless Chromium against a **stub API written for the test** (it follows `commands.service.ts`: sent → running → done, no `ok`/`done` lines, 409 on refusal); the stub has no Socket.io, so the page ran in its "every 5 s" mode.

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| CHK-1 | Stub, registered unit online | Open Checks; run a GPS check (5 min); wait for it to end | Strip: Online + "Idle, in normal service" → "GPS check (5 min) is running" with a progress bar (`0:03 of 5:00`) → Idle again | Local, 6 Dec | Pass (stub) |
| CHK-2 | Same | Count the actions; run a GPS check; look at the other diagnostics; stop button | 7 actions (status, GPS, NFC, retune, lights and sound, stop, restart); while a check runs the other diagnostics say "…running: stop it first" under their text and are off; Stop becomes the filled button | Local, 6 Dec | Pass (stub) |
| CHK-3 | Stub: trip running; then unit offline | Open Checks | Trip: diagnostics say "Checks can only run between trips" and are off, Check status still on, Restart warns about the trip. Offline: one banner, strip "Unreachable", every action off, the "between trips" reason not repeated on each row | Local, 6 Dec | Pass (stub) |
| CHK-4 | Stub with history (2 lines from yesterday, a status line, a refusal, an expired check) | Open Checks | 10 rows; ALARM, WARN, STATUS, ERROR tags; no raw `!!!`; two day separators; the status line split into parts with `GPS restarts 1` highlighted and `GPS data losses 0` not; "NFC check (5 min): no answer from the unit" row | Local, 6 Dec | Pass (stub) |
| CHK-5 | After a GPS and an NFC check | Read the log | Order sent < RESULT < finished; tags OK, RESULT, SAMPLE, RUN present; 3 RESULT rows; rendered rows = lines + commands + finished commands (25 = 25: no duplicates, none missing) | Local, 6 Dec | Pass (stub) |
| CHK-6 | Same | Filters Alerts / Key events; search "restarted"; click `#18` in the log; click a row in Recent checks; chip ✕ | Alerts = 5 rows and the badge says 5; search = 1 row; run filter = that check's 3 rows with a chip; the Recent checks row toggles (`aria-pressed`); clearing restores all 10 | Local, 6 Dec | Pass (stub) |
| CHK-7 | Log taller than its box | Scroll the log to the top while a check sends lines | "N new lines" appears, the log stays where it is; clicking it jumps to the newest line and following resumes | Local, 6 Dec | Pass (stub) |
| CHK-8 | Page scrolled 150 px inside the app, lines pushed every 5 s with nothing else changing | Follow, then read older lines | The page's scroll position stays 150 in both cases (the old `scrollIntoView` per line dragged the whole page) | Local, 6 Dec (separate script) | Pass (stub) |
| CHK-9 | Console with 32 rows | Clear; "Show N cleared"; Copy; Download | Clear empties the view and says Cleared; the server's lines are untouched and come back; copied text has one line per row in the form `2026-12-06 08:56:20  #20  RESULT  …`; file name `taptrace-01-<date>.log` | Local, 6 Dec | Pass (stub) |
| CHK-10 | Stub refuses (409) | Press Check status; press Restart | The server's message in a snackbar and the button usable again; Restart asks to confirm first | Local, 6 Dec | Pass (stub) |
| CHK-11 | 390 px phone | Open Checks; press Run | No sideways overflow; rows fit; after Run the console is at least 300 px on screen; strip height 158 → 178 px (was 217) when a check is sent | Local, 6 Dec | Pass (stub) |
| CHK-12 | Classifier | Run `classifyLine` / `splitStatus` over 38 strings copied from the firmware source (`maintenance.cpp`, `watch.cpp`, `nfc.cpp`), incl. the exact status format | 38/38: every `!!!` alarm, `err`, `RESULT`, `FIX`, "GPS data back", "PN532 answering again", "back online after", start/end lines, samples; status faults flagged (restart, loss and drop counts above 0, `nfc 0`, not ready, waiting, removed, brownout) and the healthy line has none | Local, 6 Dec | Pass |
| CHK-13 | Guide page | Open `/fleet/checks-guide` at 1440 and 390 px | New "Reading the console" table with all 9 tags; examples no longer show `ok` / `done` lines; no overflow, no console errors | Local, 6 Dec | Pass |
| CHK-14 | Real unit, firmware 12.x, real backend | Run Status, GPS check, NFC check, Retune, Lights and sound, Stop; wiggle a GPS wire during a GPS check | Strip follows the real state; every real line gets a sensible tag (an unrecognised line shows as INFO, not hidden); the ALARM row appears when the wire is wiggled; a refusal during a trip shows ERROR; compare the lines with the guide | | **Not run** |
| CHK-15 | Real backend with Socket.io (local, then Render) | Watch the Live badge and how fast lines arrive | "Live" on the console; lines within about a second of the unit's send (plus 2G delay); no duplicate rows when a socket event and the 5 s poll overlap (fixed in `useDeviceConsole`, tested only through polling) | | **Not run** |
| CHK-16 | Real phone | Open Checks on the engineer's phone | Buttons usable with a thumb, console readable, Run brings the console into view | | **Not run** |

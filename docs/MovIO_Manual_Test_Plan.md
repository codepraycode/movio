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
| LIVE-01 | Student aboard (tapped in, not out) | POST `/boarding/authenticate` with the same uid + trip | 200, `action:"tap_out"`, **no credit deducted**, `alighted_at` set on the boarding event | Verified: `boarding_deduction -1` only on tap-in rows; `alighted_at` timestamps confirmed in DB | Pass |
| LIVE-02 | Student not aboard, balance ≥ 1 | POST `/boarding/authenticate` | 200, `action:"tap_in"`, 1 credit deducted, new boarding event with `alighted_at NULL` | Verified same run | Pass |
| LIVE-03 | Students still aboard | End the trip (REST or simulator exit) | All open sessions closed (`alighted_at` set) in the same statement as the status flip | Verified: 0 open sessions on any active trip after runs; historical NULLs only on completed trips predating the column | Pass |
| LIVE-04 | Socket client connected | Driver starts a trip via `POST /trips/start` | `trip:started` arrives instantly with the full `GET /tracking/active` row shape (location fields null until first ping) | Captured at t=25.1s in listener log, payload shape confirmed | Pass |
| LIVE-05 | Socket client connected, trip active | Simulator streams GPS + taps | `location:update` every ~5s; `trip:passengers` with correct climbing/falling `passenger_count` + `action` + `student_name` on every tap | Captured: count 1→2 on tap-ins, →1 on tap-out, GPS steady at 5s intervals | Pass |
| LIVE-06 | Socket client connected | Driver ends the trip via `POST /trips/:id/end` | `trip:ended` `{trip_id}` arrives instantly | Captured at t=41.0s in listener log | Pass |
| LIVE-07 | Active trips: aboard-now count; completed: total carried | GET `/tracking/active` + `GET /admin/trips` after tap-outs | Active trip `passenger_count` = students aboard now (excludes alighted); completed trips still show total riders carried | Verified via occupancy subquery + FILTER clause; counts matched taps | Pass |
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

## 28. Route lines and live-map experience (3 Dec 2026)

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

## 29. Dashboard simulator (3 Dec 2026, local testing only)

The backend runs with `SIMULATOR_ENABLED=true`. "Local" = throwaway Postgres (+ Mosquitto for SIM-10) and headless Chromium, 3 Dec.

| ID | Setup | Steps | Expected | Run | Result |
| --- | --- | --- | --- | --- | --- |
| SIM-01 | `trips` without `is_simulated` | Run `2026-12-03_simulated_trips.sql` twice; also a fresh `schema.sql` | Both succeed; column present, default false | Local, 3 Dec | Pass (local) |
| SIM-02 | Simulator off (default) | Dashboard; `POST /admin/simulator/trips` | No Simulator entry in the sidebar; `GET /admin/simulator` says `enabled:false`; POSTs answer 404 | Local, 3 Dec (API only) | Pass (local) |
| SIM-03 | Simulator on; units: registered + vehicle + driver, registered + vehicle without driver, registered without vehicle, pending | Open the unit list; start each; start the ready unit twice; speed 200 | List shows registered units only, the two broken ones disabled with the reason; each refused with a clear message; trip records the unit (trip detail shows it); unit's last seen unchanged | Local, 3 Dec | Pass (local) |
| SIM-04 | Simulator on, route with a road line | Start at 60 km/h; wait 20 s | A position every 5 s along the line (4 steps = 0.33 km); vehicle moves on the Control Room map with a SIM tag and a "Simulated" chip | Local, 3 Dec | Pass (local) |
| SIM-05 | Route with stops only (~157 m) | Start at 60 km/h; wait 30 s | Drives straight between stops, turns at the end and comes back | Local, 3 Dec | Pass (local) |
| SIM-06 | Running simulation, student card with 3 credits | Tap the card (lowercase too); again at once; an unknown card | Tap-in, 1 credit taken, boarding stored with the bus position; repeat ignored (30 s window); unknown refused | Local, 3 Dec | Pass (local) |
| SIM-07 | One real trip and two simulated ones with boardings | Analytics, Finance, Sustainability, old ridership report, website `/live` | Only the real trip and its ride counted; public map shows only the real vehicle | Local, 3 Dec | Pass (local) |
| SIM-08 | Running simulation | End it on the Simulator page; end another from the Control Room | Trip completed, passengers alighted; the one ended elsewhere stops within 5 s | Local, 3 Dec | Pass (local) |
| SIM-09 | Running simulation | Stop and restart the backend | At start-up the leftover simulated trip is ended (log line) | Local, 3 Dec | Pass (local) |
| SIM-10 | Real reader path (bridge refactor) | Registered unit: TRIP_START, TAP, same TAP, unknown TAP, TRIP_END over MQTT | Same results as before; the reader's trip is not flagged simulated | Local, 3 Dec (Mosquitto, not flespi) | Pass (local) |
| SIM-11 | Engineer's local backend on the shared database | Run a simulated trip, watch it on the app | Vehicle moves on the app map (the app has no SIM label yet) | | |


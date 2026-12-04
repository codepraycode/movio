-- MovIO Database Schema
-- Source of truth: Chapter 3, Table 3.3 (Movio_Chapter3.docx)
-- Note: uses VARCHAR + CHECK constraints instead of native Postgres ENUM types.
-- Reason: ENUMs are painful to alter later (ALTER TYPE ... ADD VALUE has restrictions
-- inside transactions). CHECK constraints give the same guarantee and are easy to
-- change with a single migration. This is a deliberate implementation decision you
-- can mention in Chapter 4 if asked.
--
-- This file creates a FRESH database. To wipe an existing one first, run
-- db/reset.sql, then this file (docs/DEPLOYMENT.md §4.2).

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- for gen_random_uuid()

-- ============================================================
-- USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    user_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Sign-up asks for these three only. The backend lowercases both names, so
    -- "Ada" and "ada" can't be two accounts. New usernames follow a stricter rule
    -- than this check (backend/src/shared/utils/username.ts).
    username      VARCHAR(30) UNIQUE NOT NULL CHECK (username ~ '^[a-z0-9_.]{3,30}$'),
    email         VARCHAR(255) UNIQUE NOT NULL CHECK (email = lower(email)),
    password_hash VARCHAR(255) NOT NULL,
    -- Added later from the profile screen. All optional: not every user is a student.
    full_name     VARCHAR(150),
    matric_no     VARCHAR(30) UNIQUE, -- typed by the user, NOT verified. No fixed format (undergraduate, postgraduate...)
    phone         VARCHAR(20),
    -- What the account does in the transport service.
    role          VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'driver', 'transport_personnel')),
    -- Dashboard access, on top of the role. Set by the super admin (features/admins).
    is_admin      BOOLEAN NOT NULL DEFAULT false,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- NFC CREDENTIALS
-- ============================================================
CREATE TABLE IF NOT EXISTS nfc_credentials (
    credential_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    nfc_uid         VARCHAR(64) NOT NULL, -- UID read from card or HCE token
    credential_type VARCHAR(20) NOT NULL CHECK (credential_type IN ('mifare_card', 'hce_phone')),
    is_active       BOOLEAN NOT NULL DEFAULT true, -- unlinking sets false (the row stays for history)
    registered_at   TIMESTAMPTZ NOT NULL DEFAULT now(), -- when it was linked
    linked_by       UUID REFERENCES users(user_id) ON DELETE SET NULL,
    unlinked_at     TIMESTAMPTZ,
    unlinked_by     UUID REFERENCES users(user_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_nfc_credentials_uid ON nfc_credentials(nfc_uid);
-- One ACTIVE row per card UID (or phone token), and one active card per account; unlinked rows can repeat.
CREATE UNIQUE INDEX IF NOT EXISTS uq_nfc_credentials_active_uid
    ON nfc_credentials (nfc_uid) WHERE is_active;
CREATE UNIQUE INDEX IF NOT EXISTS uq_nfc_credentials_active_card_per_user
    ON nfc_credentials (user_id) WHERE is_active AND credential_type = 'mifare_card';
-- One active phone per account too (a phone links itself from the app; a new one replaces it).
CREATE UNIQUE INDEX IF NOT EXISTS uq_nfc_credentials_active_phone_per_user
    ON nfc_credentials (user_id) WHERE is_active AND credential_type = 'hce_phone';

-- ============================================================
-- PUSH TOKENS (Firebase Cloud Messaging; one row per signed-in phone)
-- ============================================================
CREATE TABLE IF NOT EXISTS push_tokens (
    token       TEXT PRIMARY KEY CHECK (length(token) BETWEEN 20 AND 4096),
    user_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens (user_id);

-- ============================================================
-- ROUTES
-- ============================================================
CREATE TABLE IF NOT EXISTS routes (
    route_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    route_name VARCHAR(150) NOT NULL,
    stops      JSONB NOT NULL DEFAULT '[]', -- [origin, ...stops, destination], each { "name", "lat", "lng" }
    path       JSONB,                       -- the road line, origin to destination: [{ "lat", "lng" }, ...]. NULL = not drawn yet
    is_active  BOOLEAN NOT NULL DEFAULT true
);

-- ============================================================
-- VEHICLES
-- ============================================================
CREATE TABLE IF NOT EXISTS vehicles (
    vehicle_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plate_number       VARCHAR(20) UNIQUE NOT NULL,
    vehicle_type       VARCHAR(20) NOT NULL CHECK (vehicle_type IN ('bus', 'cab', 'tricycle')),
    capacity           INTEGER NOT NULL DEFAULT 0,
    is_active          BOOLEAN NOT NULL DEFAULT true,
    assigned_driver_id UUID REFERENCES users(user_id), -- current driver assigned to this vehicle (FE-11), nullable
    default_route_id   UUID REFERENCES routes(route_id) -- given to trips started from the reader's button
);

-- ============================================================
-- TAPTRACE DEVICES  (was: Reader_Device)
-- ============================================================
CREATE TABLE IF NOT EXISTS taptrace_devices (
    device_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- The unit's name ("taptrace-01"): used in its MQTT topics and broker token,
    -- and written on the box. No "/", "+", "#" or spaces.
    device_code      VARCHAR(32) NOT NULL
        CONSTRAINT taptrace_devices_code_check CHECK (device_code ~ '^[a-z0-9-]{3,32}$'),
    vehicle_id       UUID REFERENCES vehicles(vehicle_id),
    sim_number       VARCHAR(20),
    firmware_version VARCHAR(20),
    last_seen        TIMESTAMPTZ,
    -- Hardware IDs recognise the physical parts. They are NOT secrets and never
    -- grant access; the broker token does that.
    hardware_mac     VARCHAR(17), -- ESP32, AA:BB:CC:DD:EE:FF
    modem_imei       VARCHAR(20), -- SIM7070G
    sim_iccid        VARCHAR(22), -- SIM card
    -- Reported IDs that differ from the saved ones, waiting for an admin to accept.
    pending_hardware JSONB,
    -- A unit adds itself as 'pending' the first time it reaches the backend. Only an
    -- admin makes it 'registered' (allowed to work) or 'removed' (shut out; the row
    -- stays because old trips point to it).
    status           VARCHAR(10) NOT NULL DEFAULT 'pending'
        CONSTRAINT taptrace_devices_status_check CHECK (status IN ('pending', 'registered', 'removed')),
    first_seen_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    registered_at    TIMESTAMPTZ, -- when an admin last registered it
    -- The latest `health` message (signal, GPS, NFC, queue ...). NULL until the unit sends one
    -- (firmware 11 never does). `last_seen` above moves with ANY message; health_at only with this one.
    health           JSONB,
    health_at        TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS taptrace_devices_code_idx ON taptrace_devices (device_code);
-- A vehicle carries at most one registered reader (units with no vehicle are not limited).
CREATE UNIQUE INDEX IF NOT EXISTS taptrace_devices_one_registered_per_vehicle
    ON taptrace_devices (vehicle_id) WHERE status = 'registered';

-- ============================================================
-- CARD ENROLMENT SESSIONS (dashboard > Cards)
-- A short "reading" window on a TapTrace unit: the taps it receives are counted per
-- card UID (3 separate taps confirm a card) instead of being treated as boardings.
-- ============================================================
CREATE TABLE IF NOT EXISTS enrol_sessions (
    session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id  UUID NOT NULL REFERENCES taptrace_devices(device_id) ON DELETE CASCADE,
    started_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    ended_at   TIMESTAMPTZ -- NULL while open (an open session past expires_at is closed when next looked at)
);
-- One open session per unit.
CREATE UNIQUE INDEX IF NOT EXISTS uq_enrol_sessions_open_per_device
    ON enrol_sessions (device_id) WHERE ended_at IS NULL;

CREATE TABLE IF NOT EXISTS enrol_taps (
    session_id UUID NOT NULL REFERENCES enrol_sessions(session_id) ON DELETE CASCADE,
    uid        VARCHAR(64) NOT NULL,
    count      INTEGER NOT NULL DEFAULT 1,
    last_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id, uid)
);

-- ============================================================
-- REMOTE CHECKS (dashboard > Fleet > a unit's "Checks")
-- device_commands: what an admin asked a unit to do (published to .../cmd, never queued:
--   a command is only sent to an online unit). The number in "command_id" is what the unit
--   puts in front of its answers on .../diag ("7 ok", "7 done", "7 err why").
-- device_diag: the lines a unit sent back. Only the last 500 per unit are kept (the backend
--   trims on insert).
-- ============================================================
CREATE TABLE IF NOT EXISTS device_commands (
    command_id   SERIAL PRIMARY KEY,
    device_id    UUID NOT NULL REFERENCES taptrace_devices(device_id) ON DELETE CASCADE,
    command      VARCHAR(10) NOT NULL
        CONSTRAINT device_commands_command_check
        CHECK (command IN ('status', 'gps', 'nfc', 'test', 'retune', 'stop', 'restart')),
    args         SMALLINT,    -- minutes for gps / nfc, otherwise NULL
    status       VARCHAR(10) NOT NULL DEFAULT 'sent'
        CONSTRAINT device_commands_status_check
        CHECK (status IN ('queued', 'sent', 'running', 'done', 'failed', 'expired')),
    requested_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS device_commands_device_idx ON device_commands (device_id, command_id DESC);
-- One running diagnostic per unit (the database enforces it, so two clicks at once can't both win).
CREATE UNIQUE INDEX IF NOT EXISTS device_commands_one_diagnostic
    ON device_commands (device_id)
    WHERE command IN ('gps', 'nfc', 'test', 'retune') AND status IN ('queued', 'sent', 'running');

CREATE TABLE IF NOT EXISTS device_diag (
    diag_id      SERIAL PRIMARY KEY,
    device_id    UUID NOT NULL REFERENCES taptrace_devices(device_id) ON DELETE CASCADE,
    command_id   INTEGER REFERENCES device_commands(command_id) ON DELETE SET NULL, -- NULL = unsolicited
    line         VARCHAR(300) NOT NULL,
    received_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_diag_device_idx ON device_diag (device_id, diag_id DESC);

-- ============================================================
-- TRIPS
-- ============================================================
CREATE TABLE IF NOT EXISTS trips (
    trip_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id  UUID NOT NULL REFERENCES vehicles(vehicle_id),
    driver_id   UUID NOT NULL REFERENCES users(user_id),
    route_id    UUID REFERENCES routes(route_id),
    device_id    UUID REFERENCES taptrace_devices(device_id),
    start_time  TIMESTAMPTZ NOT NULL DEFAULT now(),
    end_time    TIMESTAMPTZ,
    status      VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
    -- Started from the dashboard simulator (local testing only). Reports leave these out.
    is_simulated BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_trips_status ON trips(status);

-- ============================================================
-- LOCATION UPDATES
-- ============================================================
CREATE TABLE IF NOT EXISTS location_updates (
    update_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id     UUID NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
    latitude    DECIMAL(10,8) NOT NULL,
    longitude   DECIMAL(11,8) NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_location_updates_trip ON location_updates(trip_id);

-- ============================================================
-- TRIP REPLAYS (4 Dec 2026)
-- ============================================================
-- A finished real trip played again on the live maps (features/replays). Nothing is
-- written to trips or location_updates; this only remembers which replays run.
CREATE TABLE IF NOT EXISTS trip_replays (
    replay_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_trip_id  UUID NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
    started_by      UUID REFERENCES users(user_id) ON DELETE SET NULL,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at        TIMESTAMPTZ,
    ended_by        UUID REFERENCES users(user_id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_replays_running
    ON trip_replays (source_trip_id) WHERE ended_at IS NULL;

-- ============================================================
-- TRANSIT WALLETS
-- ============================================================
CREATE TABLE IF NOT EXISTS transit_wallets (
    wallet_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID UNIQUE NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    balance_credits INTEGER NOT NULL DEFAULT 0,
    last_updated    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- CREDIT TRANSACTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS credit_transactions (
    transaction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id      UUID NOT NULL REFERENCES transit_wallets(wallet_id) ON DELETE CASCADE,
    amount         INTEGER NOT NULL, -- positive = credit added, negative = deduction
    type           VARCHAR(30) NOT NULL CHECK (type IN ('topup_app', 'topup_cash', 'boarding_deduction', 'redemption')),
    reference      VARCHAR(100),
    -- Money received for a top-up (positive), or the fare value of a boarding
    -- (negative), at the fare in force at that moment.
    value_naira    INTEGER,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Stops a repeated Paystack verify (page refresh, retry) from crediting one payment twice.
CREATE UNIQUE INDEX IF NOT EXISTS credit_transactions_topup_app_reference_idx
    ON credit_transactions (reference) WHERE type = 'topup_app';

-- ============================================================
-- BOARDING EVENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS boarding_events (
    event_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id       UUID NOT NULL REFERENCES trips(trip_id),
    student_id    UUID NOT NULL REFERENCES users(user_id),
    credential_id UUID NOT NULL REFERENCES nfc_credentials(credential_id),
    boarded_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    alighted_at   TIMESTAMPTZ, -- NULL while aboard; set on tap-out, or for everyone still aboard when the trip ends
    latitude      DECIMAL(10,8),
    longitude     DECIMAL(11,8)
);
CREATE INDEX IF NOT EXISTS idx_boarding_events_student ON boarding_events(student_id);
CREATE INDEX IF NOT EXISTS idx_boarding_events_trip ON boarding_events(trip_id);

-- ============================================================
-- COMPLAINTS
-- ============================================================
CREATE TABLE IF NOT EXISTS complaints (
    complaint_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id    UUID REFERENCES users(user_id), -- null for a guest (website, no login)
    trip_id       UUID REFERENCES trips(trip_id),
    description   TEXT NOT NULL,
    status        VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved')),
    category      VARCHAR(20) NOT NULL DEFAULT 'complaint'
        CONSTRAINT complaints_category_check CHECK (category IN ('complaint', 'account_deletion')),
    contact_email VARCHAR(255),
    contact_phone VARCHAR(20),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Every complaint must be traceable to someone: a logged-in user (mobile app)
    -- OR a contact email/phone (guest, website).
    CONSTRAINT complaints_identity_check
        CHECK (student_id IS NOT NULL OR contact_email IS NOT NULL OR contact_phone IS NOT NULL)
);

-- ============================================================
-- SYSTEM SETTINGS (one row only)
-- ============================================================
CREATE TABLE IF NOT EXISTS system_settings (
    id                 SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    fare_naira         INTEGER CHECK (fare_naira BETWEEN 1 AND 100000), -- NULL = FARE_NAIRA from env
    repeat_tap_seconds INTEGER NOT NULL DEFAULT 30 CHECK (repeat_tap_seconds BETWEEN 5 AND 600),
    sustainability     JSONB NOT NULL DEFAULT '{}', -- fuel assumptions typed in by an admin
    updated_at         TIMESTAMPTZ,
    updated_by         UUID REFERENCES users(user_id) ON DELETE SET NULL
);
INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
-- Two things can reach these tables:
--   1. This backend (Express + raw pg), connecting via DATABASE_URL as the
--      `postgres` role. That role carries BYPASSRLS in Supabase, so every
--      policy (or lack of one) below is invisible to it - authorization for
--      this app is enforced entirely in Express (JWT + role middleware, see
--      backend/src/shared/middlewares/auth.middleware.ts), not in the DB.
--   2. Supabase's auto-generated PostgREST API, which exposes every table in
--      the `public` schema over HTTP to anyone holding the project's public
--      `anon` key - unless RLS is enabled. This app never uses that API, so
--      it has no reason to be reachable.
-- RLS is enabled below with NO policies attached. In Postgres that's a
-- default-deny: any role actually subject to RLS (anon, authenticated) gets
-- zero rows and zero writes, with no extra "reject" policy needed. If
-- Supabase Auth-based client access is ever added later, write narrow
-- policies for exactly what that feature needs at that point.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE nfc_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE taptrace_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrol_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrol_taps ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_diag ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE location_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_replays ENABLE ROW LEVEL SECURITY;
ALTER TABLE transit_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE boarding_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;

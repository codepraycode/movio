-- Dashboard restructure: a default route per vehicle, the naira value of every
-- credit record, and the settings the super admin can change.
--
-- For an existing database: run in the Supabase SQL Editor BEFORE pushing the code
-- that needs it. The backend that is live now keeps working with these in place.
-- A fresh database only needs schema.sql. Safe to run again.
-- Run 2026-12-01_taptrace_registration.sql first if you haven't.

-- All of it succeeds or none of it does.
BEGIN;

-- The route a trip gets when it is started from the reader's button.
ALTER TABLE vehicles
    ADD COLUMN IF NOT EXISTS default_route_id UUID REFERENCES routes(route_id);

-- Money received for a top-up (positive), or the fare value of a boarding
-- (negative), at the fare in force at that moment. NULL on rows made before this:
-- reports value those at today's fare and say so.
ALTER TABLE credit_transactions
    ADD COLUMN IF NOT EXISTS value_naira INTEGER;

-- One row only.
CREATE TABLE IF NOT EXISTS system_settings (
    id                 SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    fare_naira         INTEGER CHECK (fare_naira BETWEEN 1 AND 100000), -- NULL = FARE_NAIRA from env
    repeat_tap_seconds INTEGER NOT NULL DEFAULT 30 CHECK (repeat_tap_seconds BETWEEN 5 AND 600),
    sustainability     JSONB NOT NULL DEFAULT '{}', -- fuel assumptions typed in by an admin
    updated_at         TIMESTAMPTZ,
    updated_by         UUID REFERENCES users(user_id) ON DELETE SET NULL
);
INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Same lock-out as every other app table (see the end of schema.sql).
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;

COMMIT;

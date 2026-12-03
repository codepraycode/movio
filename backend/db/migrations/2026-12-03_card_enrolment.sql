-- Card enrolment from the dashboard (plan step B7): link a card to an account, unlink it,
-- and the short "reading" sessions on a TapTrace unit that collect a card's taps.
--
-- For a database created before 3 Dec 2026: run in the Supabase SQL Editor BEFORE
-- pushing the code that needs it. A fresh database only needs schema.sql.
-- Safe to run again.
--
-- Unlinking keeps the row (is_active = false + who/when), so boarding history still
-- points at the card that was used. That is why the card's UID can no longer be UNIQUE
-- for the whole table: only ONE ACTIVE row per UID, and one active card per account.
--
-- If the last CREATE UNIQUE INDEX fails, some account has two active cards. Find them with
--   SELECT user_id, count(*) FROM nfc_credentials
--   WHERE is_active AND credential_type = 'mifare_card' GROUP BY user_id HAVING count(*) > 1;
-- unlink the extras (UPDATE nfc_credentials SET is_active = false WHERE credential_id = '...')
-- and run this file again. Nothing is lost: the earlier statements are repeatable.

-- 1. nfc_credentials: history columns, partial unique indexes
ALTER TABLE nfc_credentials
    ADD COLUMN IF NOT EXISTS linked_by   UUID REFERENCES users(user_id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS unlinked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS unlinked_by UUID REFERENCES users(user_id) ON DELETE SET NULL;

-- The old inline UNIQUE on nfc_uid (Postgres names it <table>_<column>_key).
ALTER TABLE nfc_credentials DROP CONSTRAINT IF EXISTS nfc_credentials_nfc_uid_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_nfc_credentials_active_uid
    ON nfc_credentials (nfc_uid) WHERE is_active;
CREATE UNIQUE INDEX IF NOT EXISTS uq_nfc_credentials_active_card_per_user
    ON nfc_credentials (user_id) WHERE is_active AND credential_type = 'mifare_card';

-- 2. Reading sessions on a unit, and the taps they collected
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

ALTER TABLE enrol_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrol_taps ENABLE ROW LEVEL SECURITY;

-- Unit health reports (plan step B5): the latest `health` message a TapTrace unit sent,
-- and when. The dashboard shows signal, GPS, NFC and queue figures from it.
--
-- For a database created before 3 Dec 2026: run in the Supabase SQL Editor BEFORE
-- pushing the code that needs it. A fresh database only needs schema.sql.
-- Only adds two nullable columns (the old backend keeps working). Safe to run twice.

ALTER TABLE taptrace_devices
    ADD COLUMN IF NOT EXISTS health    JSONB,       -- the unit's latest report (validated by the backend)
    ADD COLUMN IF NOT EXISTS health_at TIMESTAMPTZ; -- when it arrived; NULL = never sent one

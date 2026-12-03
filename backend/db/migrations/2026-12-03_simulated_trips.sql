-- Trips started from the dashboard simulator (Dashboard > Simulator, local testing only)
-- are flagged, so Analytics, Finance and Sustainability can leave them out and the
-- public website map never shows them.
--
-- For an existing database: run in the Supabase SQL Editor BEFORE starting a backend
-- with this code. Safe to run again. A fresh database only needs schema.sql.

ALTER TABLE trips
    ADD COLUMN IF NOT EXISTS is_simulated BOOLEAN NOT NULL DEFAULT false;

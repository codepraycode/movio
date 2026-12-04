-- Trip replays (4 Dec 2026). The super admin picks a finished real TapTrace trip and the
-- backend plays its recorded GPS points again, at their original pace and on a loop,
-- on every live map next to the real trips. A replay writes nothing to trips or
-- location_updates: the source trip is only read. This table only remembers which
-- replays are running, so they carry on after a restart.
--
-- For an existing database: run in the Supabase SQL Editor BEFORE pushing the code.
-- A fresh database only needs schema.sql. Safe to run again.

CREATE TABLE IF NOT EXISTS trip_replays (
    replay_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_trip_id  UUID NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
    started_by      UUID REFERENCES users(user_id) ON DELETE SET NULL,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at        TIMESTAMPTZ,
    ended_by        UUID REFERENCES users(user_id) ON DELETE SET NULL
);
-- One running replay per recorded trip.
CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_replays_running
    ON trip_replays (source_trip_id) WHERE ended_at IS NULL;

-- Same rule as the other app tables: RLS on with no policies, so PostgREST can't read it.
ALTER TABLE trip_replays ENABLE ROW LEVEL SECURITY;

-- TapTrace units now add themselves ('pending') and an admin registers or removes them.
-- Replaces taptrace_devices.is_active with a status column.
--
-- For a database created before 1 Dec 2026: run in the Supabase SQL Editor BEFORE
-- pushing the code that needs it. A fresh database only needs schema.sql.
-- Safe to run again. Existing units: active ones stay registered, deactivated ones
-- become removed.

DO $$
BEGIN
    -- is_active only exists before this migration, so a second run does nothing.
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'taptrace_devices'
          AND column_name = 'is_active'
    ) THEN
        RAISE NOTICE 'Nothing to do: taptrace_devices has no is_active column.';
        RETURN;
    END IF;

    -- Everything below succeeds or fails together.
    ALTER TABLE taptrace_devices
        ADD COLUMN status VARCHAR(10) NOT NULL DEFAULT 'pending'
            CONSTRAINT taptrace_devices_status_check
            CHECK (status IN ('pending', 'registered', 'removed')),
        ADD COLUMN first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        ALTER COLUMN registered_at DROP NOT NULL,
        ALTER COLUMN registered_at DROP DEFAULT;

    UPDATE taptrace_devices SET
        status = CASE WHEN is_active THEN 'registered' ELSE 'removed' END,
        -- the best record we have of when we first knew about these units
        first_seen_at = registered_at;

    DROP INDEX IF EXISTS taptrace_devices_one_active_per_vehicle;
    ALTER TABLE taptrace_devices DROP COLUMN is_active;
    UPDATE taptrace_devices SET vehicle_id = NULL WHERE status = 'removed';

    CREATE UNIQUE INDEX taptrace_devices_one_registered_per_vehicle
        ON taptrace_devices (vehicle_id) WHERE status = 'registered';
END $$;

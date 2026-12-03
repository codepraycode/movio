-- Remote checks (plan step B6): commands an admin sends to a TapTrace unit and the lines it
-- sends back.
--
-- For a database created before 3 Dec 2026: run in the Supabase SQL Editor BEFORE pushing the
-- code that needs it. A fresh database only needs schema.sql. Only adds two tables (the old
-- backend keeps working). Safe to run twice. Needs taptrace_devices and users to exist.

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

ALTER TABLE device_commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_diag ENABLE ROW LEVEL SECURITY;

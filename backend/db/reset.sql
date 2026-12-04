-- ============================================================
-- DESTRUCTIVE: deletes ALL MovIO app data. There is no undo.
-- ============================================================
-- Drops every table this backend owns: users, wallets, cards, vehicles, routes,
-- devices, trips, locations, boardings, complaints and settings.
--
-- It deliberately does NOT touch the website's `waitlist` and `survey_responses`
-- tables (website/supabase/schema.sql). They live in the same Supabase project
-- and are research data for the report. Do not add them here.
--
-- Run db/schema.sql straight afterwards to recreate the tables
-- (docs/DEPLOYMENT.md §4.2).

-- One statement, so it either removes everything listed or nothing. No CASCADE:
-- if something not listed here depends on these tables, this fails instead of
-- silently deleting it too.
DROP TABLE IF EXISTS
    system_settings,
    device_diag,
    device_commands,
    enrol_taps,
    enrol_sessions,
    complaints,
    boarding_events,
    credit_transactions,
    transit_wallets,
    trip_replays,
    location_updates,
    trips,
    taptrace_devices,
    routes,
    vehicles,
    push_tokens,
    nfc_credentials,
    users;

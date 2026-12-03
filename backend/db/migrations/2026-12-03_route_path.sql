-- Routes get a road line: the points a vehicle follows from origin to destination,
-- drawn by an admin on the dashboard so the maps show the real road.
-- Shape: [{ "lat": 7.3, "lng": 5.13 }, ...]. NULL = not drawn yet; clients then draw
-- straight segments between the stops.
--
-- For an existing database: run in the Supabase SQL Editor BEFORE pushing the code
-- that needs it. The backend that is live now keeps working with it in place.
-- A fresh database only needs schema.sql. Safe to run again.

ALTER TABLE routes
    ADD COLUMN IF NOT EXISTS path JSONB;

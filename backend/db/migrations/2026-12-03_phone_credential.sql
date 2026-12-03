-- A phone that taps to board (Android HCE) is linked from the student app
-- (POST /api/v1/users/me/phone). Like cards, an account has at most ONE active phone:
-- linking a new phone turns the old one off. The backend already does that in a
-- transaction; this index makes the database refuse a second active phone too.
--
-- For an existing database: run in the Supabase SQL Editor BEFORE pushing the code.
-- No other change is needed: nfc_credentials already allows credential_type 'hce_phone'.
-- A fresh database only needs schema.sql. Safe to run again.

CREATE UNIQUE INDEX IF NOT EXISTS uq_nfc_credentials_active_phone_per_user
    ON nfc_credentials (user_id) WHERE is_active AND credential_type = 'hce_phone';

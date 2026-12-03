-- Push notifications (Firebase Cloud Messaging). The student app registers the phone's
-- FCM token after sign-in (POST /api/v1/users/me/push-token) and removes it on sign-out.
-- The backend sends each tap's result to every token of the account (one account may be
-- signed in on more than one phone). A token belongs to one account at a time: signing
-- in as someone else on the same phone moves it.
--
-- For an existing database: run in the Supabase SQL Editor BEFORE pushing the code.
-- A fresh database only needs schema.sql. Safe to run again.

CREATE TABLE IF NOT EXISTS push_tokens (
    token       TEXT PRIMARY KEY CHECK (length(token) BETWEEN 20 AND 4096),
    user_id     UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens (user_id);

-- Same rule as the other app tables: RLS on with no policies, so PostgREST can't read it.
ALTER TABLE push_tokens ENABLE ROW LEVEL SECURITY;

-- Give an account extra rights. There is no screen for this yet, so run the line
-- you need in the Supabase SQL Editor, with the account's email in lowercase.
-- Register the account first (app or POST /api/v1/auth/register).
--
-- The person must log out and in again: rights are written into the login token.
-- A removed right therefore lasts until their current token expires
-- (JWT_EXPIRES_IN, 12 h by default).

-- Dashboard access (the account stays a normal user too):
-- UPDATE users SET is_admin = true WHERE email = 'you@example.com';

-- Driver (can be assigned to a vehicle and start trips):
-- UPDATE users SET role = 'driver' WHERE email = 'driver@example.com';

-- Transport desk (can take cash top-ups):
-- UPDATE users SET role = 'transport_personnel' WHERE email = 'desk@example.com';

-- Check who has what:
SELECT username, email, role, is_admin, created_at FROM users ORDER BY created_at;

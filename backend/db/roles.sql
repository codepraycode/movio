-- Give an account a role in the transport service. There is no screen for this yet,
-- so run the line you need in the Supabase SQL Editor, with the account's email in
-- lowercase. Register the account first (app or POST /api/v1/auth/register).
--
-- Admin rights are NOT granted here: the super admin (SUPER_ADMIN_EMAIL) adds
-- admins on the dashboard's Admins page, or run `yarn admin add <email>` in backend/.
--
-- The person must log out and in again: rights are written into the login token.
-- A removed role therefore lasts until their current token expires
-- (JWT_EXPIRES_IN, 12 h by default).

-- Driver (can be assigned to a vehicle and start trips):
-- UPDATE users SET role = 'driver' WHERE email = 'driver@example.com';

-- Transport desk (can take cash top-ups):
-- UPDATE users SET role = 'transport_personnel' WHERE email = 'desk@example.com';

-- Check who has what:
SELECT username, email, role, is_admin, created_at FROM users ORDER BY created_at;

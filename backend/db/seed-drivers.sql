-- Five placeholder driver accounts, for trying out trips (`yarn trips start`) and
-- assigning a driver to a vehicle on the dashboard's Fleet page.
--
-- Run in the Supabase SQL Editor (or psql) after schema.sql. Safe to run again: an
-- account that already exists is left alone.
--
-- These accounts CAN'T LOG IN. The hash below belongs to a random password that was
-- thrown away, so nobody can sign in as them (this database is shared with the
-- deployed backend). A trip only needs the driver's user id, not a login. To give a
-- real driver a login, register them through the app and run db/roles.sql instead.
--
-- Emails use the reserved ".test" domain, so nothing can ever be sent to them.
-- To remove them: DELETE FROM users WHERE email LIKE '%@movio.test';

WITH new_drivers AS (
    INSERT INTO users (username, email, password_hash, full_name, role)
    VALUES
        ('driver.one',   'driver.one@movio.test',   '$2a$10$a0bA9h.dQkm5exZT01tvoOcjdI6qL48gktdfiKExfvQojBHbDm88K', 'Driver One',   'driver'),
        ('driver.two',   'driver.two@movio.test',   '$2a$10$a0bA9h.dQkm5exZT01tvoOcjdI6qL48gktdfiKExfvQojBHbDm88K', 'Driver Two',   'driver'),
        ('driver.three', 'driver.three@movio.test', '$2a$10$a0bA9h.dQkm5exZT01tvoOcjdI6qL48gktdfiKExfvQojBHbDm88K', 'Driver Three', 'driver'),
        ('driver.four',  'driver.four@movio.test',  '$2a$10$a0bA9h.dQkm5exZT01tvoOcjdI6qL48gktdfiKExfvQojBHbDm88K', 'Driver Four',  'driver'),
        ('driver.five',  'driver.five@movio.test',  '$2a$10$a0bA9h.dQkm5exZT01tvoOcjdI6qL48gktdfiKExfvQojBHbDm88K', 'Driver Five',  'driver')
    ON CONFLICT DO NOTHING
    RETURNING user_id
)
-- Every account has a wallet (registration makes one too).
INSERT INTO transit_wallets (user_id, balance_credits)
SELECT user_id, 0 FROM new_drivers
ON CONFLICT (user_id) DO NOTHING;

-- Check:
SELECT username, email, role, user_id FROM users WHERE role = 'driver' ORDER BY username;

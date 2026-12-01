import type { PoolClient } from 'pg';
import { query, pool } from '../../config/db';
import type { User } from '../../types';

export { pool };

export async function findUserByEmail(email: string): Promise<User | undefined> {
    const result = await query<User>('SELECT * FROM users WHERE email = $1', [email]);
    return result.rows[0];
}

/**
 * Is this text already someone's matric number? A username must not be: the
 * website top-up accepts both in one box.
 */
export async function isMatricNumber(client: PoolClient, value: string): Promise<boolean> {
    const result = await client.query('SELECT 1 FROM users WHERE matric_no = upper($1)', [value]);
    return result.rows.length > 0;
}

export type NewUserInput = Pick<User, 'username' | 'email'> & { passwordHash: string };

export type InsertedUser = Omit<User, 'password_hash'>;

// role and is_admin are left to their database defaults ('user', false).
export async function insertUser(client: PoolClient, data: NewUserInput): Promise<InsertedUser> {
    const result = await client.query<InsertedUser>(
        `INSERT INTO users (username, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING user_id, username, email, full_name, matric_no, phone, role, is_admin, created_at`,
        [data.username, data.email, data.passwordHash]
    );
    return result.rows[0];
}

export async function insertWallet(client: PoolClient, userId: string): Promise<void> {
    // Every account gets a wallet at zero balance on registration
    await client.query(
        `INSERT INTO transit_wallets (user_id, balance_credits) VALUES ($1, 0)`,
        [userId]
    );
}

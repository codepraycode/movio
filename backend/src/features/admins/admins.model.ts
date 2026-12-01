import type { PoolClient } from 'pg';
import { query } from '../../config/db';
import type { User } from '../../types';
import type { AdminRow } from './admins.types';

export async function listAdmins(): Promise<AdminRow[]> {
    const result = await query<AdminRow>(
        `SELECT user_id, username, full_name, email
         FROM users WHERE is_admin
         ORDER BY COALESCE(full_name, username)`
    );
    return result.rows;
}

/** What the admin guards need to know about the person making a request. */
export async function findAccessById(
    userId: string
): Promise<Pick<User, 'email' | 'is_admin'> | undefined> {
    const result = await query<Pick<User, 'email' | 'is_admin'>>(
        'SELECT email, is_admin FROM users WHERE user_id = $1',
        [userId]
    );
    return result.rows[0];
}

/** Returns the changed row, or undefined if it was already set that way (or is gone). */
export async function setAdmin(userId: string, isAdmin: boolean): Promise<AdminRow | undefined> {
    const result = await query<AdminRow>(
        `UPDATE users SET is_admin = $2
         WHERE user_id = $1 AND is_admin <> $2
         RETURNING user_id, username, full_name, email`,
        [userId, isAdmin]
    );
    return result.rows[0];
}

/** Used only while creating the super admin, inside the same transaction. */
export async function markAdmin(client: PoolClient, userId: string): Promise<void> {
    await client.query('UPDATE users SET is_admin = true WHERE user_id = $1', [userId]);
}

export async function setAdminAndPassword(userId: string, passwordHash: string): Promise<void> {
    await query('UPDATE users SET is_admin = true, password_hash = $2 WHERE user_id = $1', [
        userId,
        passwordHash,
    ]);
}

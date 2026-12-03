import { query } from '../../config/db';

// One row per signed-in phone (FCM registration token). See db/migrations/2026-12-03_push_tokens.sql.

/** Saves the token for this account. A token already held by another account moves here. */
export async function upsertToken(userId: string, token: string): Promise<void> {
    await query(
        `INSERT INTO push_tokens (token, user_id) VALUES ($1, $2)
         ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, updated_at = now()`,
        [token, userId]
    );
}

/** Removes the token, only if it is this account's (sign-out). */
export async function deleteToken(userId: string, token: string): Promise<void> {
    await query(`DELETE FROM push_tokens WHERE token = $1 AND user_id = $2`, [token, userId]);
}

/** Removes a token FCM says no longer exists. */
export async function deleteDeadToken(token: string): Promise<void> {
    await query(`DELETE FROM push_tokens WHERE token = $1`, [token]);
}

export async function findTokensOfUser(userId: string): Promise<string[]> {
    const result = await query<{ token: string }>(
        `SELECT token FROM push_tokens WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 5`,
        [userId]
    );
    return result.rows.map((r) => r.token);
}

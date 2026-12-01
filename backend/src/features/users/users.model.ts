import { query } from '../../config/db';
import type { UserRole } from '../../types';
import type { Profile, UpdateProfileDto, UserSummary } from './users.types';

export async function listUsersByRole(role?: UserRole): Promise<UserSummary[]> {
    const result = await query<UserSummary>(
        `SELECT user_id, username, full_name, email, role, is_admin
         FROM users
         WHERE $1::text IS NULL OR role = $1
         ORDER BY COALESCE(full_name, username)`,
        [role ?? null]
    );
    return result.rows;
}

export async function findProfileById(userId: string): Promise<Profile | undefined> {
    const result = await query<Profile>(
        `SELECT user_id, username, email, full_name, matric_no, phone, role, is_admin, created_at
         FROM users WHERE user_id = $1`,
        [userId]
    );
    return result.rows[0];
}

/** Is this text another account's username? Then it can't be this one's matric number. */
export async function isOtherUsername(value: string, userId: string): Promise<boolean> {
    const result = await query('SELECT 1 FROM users WHERE username = lower($1) AND user_id <> $2', [
        value,
        userId,
    ]);
    return result.rows.length > 0;
}

/**
 * Updates only the fields present in `changes`. Each column has a flag ("was it
 * sent?") because null is a real value here: it clears the field.
 */
export async function updateProfile(
    userId: string,
    changes: UpdateProfileDto
): Promise<Profile | undefined> {
    const result = await query<Profile>(
        `UPDATE users SET
            full_name = CASE WHEN $2::boolean THEN $3 ELSE full_name END,
            matric_no = CASE WHEN $4::boolean THEN $5 ELSE matric_no END,
            phone     = CASE WHEN $6::boolean THEN $7 ELSE phone END
         WHERE user_id = $1
         RETURNING user_id, username, email, full_name, matric_no, phone, role, is_admin, created_at`,
        [
            userId,
            changes.full_name !== undefined,
            changes.full_name ?? null,
            changes.matric_no !== undefined,
            changes.matric_no ?? null,
            changes.phone !== undefined,
            changes.phone ?? null,
        ]
    );
    return result.rows[0];
}

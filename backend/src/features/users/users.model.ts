import { query } from '../../config/db';
import type { UserRole } from '../../types';
import type { Profile, UpdateProfileDto, UserSummary } from './users.types';

/** All users, or those with a role. With `search`, the first 20 matches. */
export async function listUsersByRole(
    role?: UserRole,
    search?: string,
    withoutCard = false
): Promise<UserSummary[]> {
    const result = await query<UserSummary>(
        `SELECT user_id, username, full_name, email, role, is_admin
         FROM users
         WHERE ($1::text IS NULL OR role = $1)
           AND ($2::text IS NULL
                OR username ILIKE $2 OR email ILIKE $2
                OR full_name ILIKE $2 OR matric_no ILIKE $2)
           AND (NOT $3::boolean OR NOT EXISTS (
                SELECT 1 FROM nfc_credentials c
                WHERE c.user_id = users.user_id AND c.is_active AND c.credential_type = 'mifare_card'))
         ORDER BY COALESCE(full_name, username)
         LIMIT CASE WHEN $2::text IS NULL THEN NULL ELSE 20 END`,
        [role ?? null, search ? `%${search}%` : null, withoutCard]
    );
    return result.rows;
}

export async function findPlatesDrivenBy(userId: string): Promise<string[]> {
    const result = await query<{ plate_number: string }>(
        'SELECT plate_number FROM vehicles WHERE assigned_driver_id = $1 ORDER BY plate_number',
        [userId]
    );
    return result.rows.map((row) => row.plate_number);
}

export async function updateRole(userId: string, role: UserRole): Promise<UserSummary | undefined> {
    const result = await query<UserSummary>(
        `UPDATE users SET role = $2 WHERE user_id = $1
         RETURNING user_id, username, full_name, email, role, is_admin`,
        [userId, role]
    );
    return result.rows[0];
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

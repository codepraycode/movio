import { query } from '../../config/db';
import type { SustainabilityAssumptions } from '../../types';
import type { SettingsRow } from './settings.types';

export async function readSettings(): Promise<SettingsRow | undefined> {
    const result = await query<SettingsRow>(
        `SELECT s.fare_naira, s.repeat_tap_seconds, s.sustainability, s.updated_at,
                COALESCE(u.full_name, u.username) AS updated_by_name
         FROM system_settings s
         LEFT JOIN users u ON u.user_id = s.updated_by
         WHERE s.id = 1`
    );
    return result.rows[0];
}

// The single row is created by schema.sql; this covers a database where it was deleted.
async function ensureRow(): Promise<void> {
    await query('INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
}

export interface RulesPatch {
    fare_naira?: number | null;
    repeat_tap_seconds?: number | null;
}

export async function saveRules(patch: RulesPatch, userId: string): Promise<void> {
    await ensureRow();
    // fare_naira may be set to NULL on purpose, so a flag says whether it was sent.
    await query(
        `UPDATE system_settings SET
            fare_naira = CASE WHEN $1::boolean THEN $2::int ELSE fare_naira END,
            repeat_tap_seconds = COALESCE($3::int, repeat_tap_seconds),
            updated_at = now(),
            updated_by = $4
         WHERE id = 1`,
        [
            patch.fare_naira !== undefined,
            patch.fare_naira ?? null,
            patch.repeat_tap_seconds ?? null,
            userId,
        ]
    );
}

export async function saveSustainability(
    assumptions: SustainabilityAssumptions,
    userId: string
): Promise<void> {
    await ensureRow();
    await query(
        `UPDATE system_settings SET sustainability = $1::jsonb, updated_at = now(), updated_by = $2
         WHERE id = 1`,
        [JSON.stringify(assumptions), userId]
    );
}

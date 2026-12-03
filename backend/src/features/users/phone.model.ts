import { pool, query } from '../../config/db';

// A linked phone is a row in nfc_credentials with credential_type = 'hce_phone'.
// nfc_uid holds the phone's token instead of a card UID, so boarding looks both up
// the same way (boarding.model.ts findActiveCredentialByUid).

export interface PhoneRow {
    credential_id: string;
    nfc_uid: string; // the token
    registered_at: Date; // when it was linked
}

export async function findActivePhone(userId: string): Promise<PhoneRow | undefined> {
    const result = await query<PhoneRow>(
        `SELECT credential_id, nfc_uid, registered_at
         FROM nfc_credentials
         WHERE user_id = $1 AND credential_type = 'hce_phone' AND is_active`,
        [userId]
    );
    return result.rows[0];
}

/**
 * Links a new phone and turns off any phone linked before, in one transaction: an
 * account has one phone at a time, so linking from a new (or reinstalled) phone
 * replaces the old one. The old row stays for boarding history.
 * Returns undefined when the account doesn't exist.
 */
export async function replacePhone(userId: string, token: string): Promise<PhoneRow | undefined> {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // Locking the account makes two links at the same moment wait for each other.
        const user = await client.query('SELECT 1 FROM users WHERE user_id = $1 FOR UPDATE', [
            userId,
        ]);
        if (user.rows.length === 0) {
            await client.query('ROLLBACK');
            return undefined;
        }
        await client.query(
            `UPDATE nfc_credentials
             SET is_active = false, unlinked_at = now(), unlinked_by = $1
             WHERE user_id = $1 AND credential_type = 'hce_phone' AND is_active`,
            [userId]
        );
        const inserted = await client.query<PhoneRow>(
            `INSERT INTO nfc_credentials (user_id, nfc_uid, credential_type, linked_by)
             VALUES ($1, $2, 'hce_phone', $1)
             RETURNING credential_id, nfc_uid, registered_at`,
            [userId, token]
        );
        await client.query('COMMIT');
        return inserted.rows[0];
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

/** Turns the account's phone off. Returns false when no phone was linked. */
export async function unlinkPhone(userId: string): Promise<boolean> {
    const result = await query(
        `UPDATE nfc_credentials
         SET is_active = false, unlinked_at = now(), unlinked_by = $1
         WHERE user_id = $1 AND credential_type = 'hce_phone' AND is_active`,
        [userId]
    );
    return (result.rowCount ?? 0) > 0;
}

export interface ActiveCredentialRow {
    credential_type: 'mifare_card' | 'hce_phone';
    nfc_uid: string;
    registered_at: Date;
}

/** The account's working card and phone (at most one of each, by the database's indexes). */
export async function findActiveCredentials(userId: string): Promise<ActiveCredentialRow[]> {
    const result = await query<ActiveCredentialRow>(
        `SELECT credential_type, nfc_uid, registered_at
         FROM nfc_credentials
         WHERE user_id = $1 AND is_active`,
        [userId]
    );
    return result.rows;
}

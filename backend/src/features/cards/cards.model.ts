import { query } from '../../config/db';
import type { CardRow, EnrolSessionRow, EnrolTap } from './cards.types';

// ---------------------------------------------------------------- reading sessions

const SELECT_SESSION = `
    SELECT s.session_id, s.device_id, d.device_code, s.started_at, s.expires_at, s.ended_at
    FROM enrol_sessions s
    JOIN taptrace_devices d ON d.device_id = s.device_id
`;

export async function findSessionById(sessionId: string): Promise<EnrolSessionRow | undefined> {
    const result = await query<EnrolSessionRow>(`${SELECT_SESSION} WHERE s.session_id = $1`, [
        sessionId,
    ]);
    return result.rows[0];
}

/** The unit's session that is still running: not stopped and not past its time. */
export async function findOpenSessionByDevice(
    deviceId: string
): Promise<EnrolSessionRow | undefined> {
    const result = await query<EnrolSessionRow>(
        `${SELECT_SESSION}
         WHERE s.device_id = $1 AND s.ended_at IS NULL AND s.expires_at > now()`,
        [deviceId]
    );
    return result.rows[0];
}

/**
 * Closes sessions whose time ran out (they are only ever closed when somebody looks, or by
 * the timer set when they start). Their end is when they expired. Returns the ids closed.
 */
export async function closeExpiredSessions(): Promise<string[]> {
    const result = await query<{ session_id: string }>(
        `UPDATE enrol_sessions SET ended_at = expires_at
         WHERE ended_at IS NULL AND expires_at <= now()
         RETURNING session_id`
    );
    return result.rows.map((row) => row.session_id);
}

export async function insertSession(
    deviceId: string,
    startedBy: string,
    minutes: number
): Promise<string> {
    const result = await query<{ session_id: string }>(
        `INSERT INTO enrol_sessions (device_id, started_by, expires_at)
         VALUES ($1, $2, now() + make_interval(mins => $3))
         RETURNING session_id`,
        [deviceId, startedBy, minutes]
    );
    return result.rows[0].session_id;
}

/** Ends a session that is still open. Returns false when it was already over. */
export async function endSession(sessionId: string): Promise<boolean> {
    const result = await query(
        `UPDATE enrol_sessions SET ended_at = now()
         WHERE session_id = $1 AND ended_at IS NULL`,
        [sessionId]
    );
    return (result.rowCount ?? 0) > 0;
}

/** Ends whatever session the unit has open. Returns its id, or undefined if none. */
export async function endOpenSessionOfDevice(deviceId: string): Promise<string | undefined> {
    const result = await query<{ session_id: string }>(
        `UPDATE enrol_sessions SET ended_at = now()
         WHERE device_id = $1 AND ended_at IS NULL
         RETURNING session_id`,
        [deviceId]
    );
    return result.rows[0]?.session_id;
}

/** Ends the open session of any unit on this vehicle (a trip has started on it). */
export async function endOpenSessionsOfVehicle(vehicleId: string): Promise<string[]> {
    const result = await query<{ session_id: string }>(
        `UPDATE enrol_sessions SET ended_at = now()
         WHERE ended_at IS NULL
           AND device_id IN (SELECT device_id FROM taptrace_devices WHERE vehicle_id = $1)
         RETURNING session_id`,
        [vehicleId]
    );
    return result.rows.map((r) => r.session_id);
}

/** Gives a running session `minutes` more from now. Returns false when it is already over. */
export async function extendSession(sessionId: string, minutes: number): Promise<boolean> {
    const result = await query(
        `UPDATE enrol_sessions SET expires_at = now() + make_interval(mins => $2)
         WHERE session_id = $1 AND ended_at IS NULL AND expires_at > now()`,
        [sessionId, minutes]
    );
    return (result.rowCount ?? 0) > 0;
}

// ---------------------------------------------------------------- taps

/** One more tap of this card in this session. Returns the new count. */
export async function addTap(sessionId: string, uid: string): Promise<number> {
    const result = await query<{ count: number }>(
        `INSERT INTO enrol_taps (session_id, uid) VALUES ($1, $2)
         ON CONFLICT (session_id, uid)
         DO UPDATE SET count = enrol_taps.count + 1, last_at = now()
         RETURNING count`,
        [sessionId, uid]
    );
    return result.rows[0].count;
}

export async function listTaps(sessionId: string): Promise<EnrolTap[]> {
    const result = await query<EnrolTap>(
        `SELECT t.uid, t.count, t.last_at, u.username AS linked_to
         FROM enrol_taps t
         LEFT JOIN nfc_credentials c ON c.nfc_uid = t.uid AND c.is_active
         LEFT JOIN users u ON u.user_id = c.user_id
         WHERE t.session_id = $1
         ORDER BY t.last_at DESC`,
        [sessionId]
    );
    return result.rows;
}

export async function findTapCount(sessionId: string, uid: string): Promise<number> {
    const result = await query<{ count: number }>(
        'SELECT count FROM enrol_taps WHERE session_id = $1 AND uid = $2',
        [sessionId, uid]
    );
    return result.rows[0]?.count ?? 0;
}

// ---------------------------------------------------------------- cards

/** The username of the account this UID is linked to right now, if any. */
export async function findActiveOwnerOfUid(uid: string): Promise<string | undefined> {
    const result = await query<{ username: string }>(
        `SELECT u.username
         FROM nfc_credentials c JOIN users u ON u.user_id = c.user_id
         WHERE c.nfc_uid = $1 AND c.is_active`,
        [uid]
    );
    return result.rows[0]?.username;
}

const SELECT_CARD = `
    SELECT c.credential_id, c.nfc_uid, c.credential_type, c.registered_at,
           u.user_id, u.username, u.full_name,
           lb.username AS linked_by_username
    FROM nfc_credentials c
    JOIN users u ON u.user_id = c.user_id
    LEFT JOIN users lb ON lb.user_id = c.linked_by
`;

/** Cards that work now. With `search`, the first 50 whose UID or owner matches. */
export async function listActiveCards(search?: string): Promise<CardRow[]> {
    const result = await query<CardRow>(
        `${SELECT_CARD}
         WHERE c.is_active
           AND ($1::text IS NULL
                OR c.nfc_uid ILIKE $1 OR u.username ILIKE $1 OR u.email ILIKE $1
                OR u.full_name ILIKE $1 OR u.matric_no ILIKE $1)
         ORDER BY c.registered_at DESC
         LIMIT 50`,
        [search ? `%${search}%` : null]
    );
    return result.rows;
}

export async function findCardById(credentialId: string): Promise<CardRow | undefined> {
    const result = await query<CardRow>(`${SELECT_CARD} WHERE c.credential_id = $1`, [
        credentialId,
    ]);
    return result.rows[0];
}

/** Links a card. A unique-index violation (card or account already has an active one) is thrown. */
export async function insertCard(uid: string, userId: string, linkedBy: string): Promise<string> {
    const result = await query<{ credential_id: string }>(
        `INSERT INTO nfc_credentials (user_id, nfc_uid, credential_type, linked_by)
         VALUES ($1, $2, 'mifare_card', $3)
         RETURNING credential_id`,
        [userId, uid, linkedBy]
    );
    return result.rows[0].credential_id;
}

/** Turns a card off, keeping the row for history. Returns false when it was not active. */
export async function unlinkCard(credentialId: string, unlinkedBy: string): Promise<boolean> {
    const result = await query(
        `UPDATE nfc_credentials
         SET is_active = false, unlinked_at = now(), unlinked_by = $2
         WHERE credential_id = $1 AND is_active`,
        [credentialId, unlinkedBy]
    );
    return (result.rowCount ?? 0) > 0;
}

export async function userExists(userId: string): Promise<boolean> {
    const result = await query('SELECT 1 FROM users WHERE user_id = $1', [userId]);
    return result.rows.length > 0;
}

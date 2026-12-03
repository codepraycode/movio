import type { PoolClient } from 'pg';
import { query, pool } from '../../config/db';
import type { BoardingEvent, NfcCredential, TransitWallet } from '../../types';
import type { StudentTripRow } from './boarding.types';

export { pool };

export type ActiveCredential = Pick<
    NfcCredential,
    'credential_id' | 'user_id' | 'is_active' | 'credential_type'
> & { display_name: string };

export async function findActiveCredentialByUid(uid: string): Promise<ActiveCredential | undefined> {
    const result = await query<ActiveCredential>(
        `SELECT c.credential_id, c.user_id, c.is_active, c.credential_type,
                COALESCE(u.full_name, u.username) AS display_name
         FROM nfc_credentials c
         JOIN users u ON u.user_id = c.user_id
         WHERE c.nfc_uid = $1 AND c.is_active`, // an unlinked card's row stays for history; only one row per UID is active
        [uid]
    );
    return result.rows[0];
}

export type WalletBalance = Pick<TransitWallet, 'wallet_id' | 'balance_credits'>;

/**
 * The student's wallet, locked (FOR UPDATE) until the transaction ends. A second tap for
 * the same student waits here until the first one has committed, so it sees the first
 * tap's result instead of racing it.
 */
export async function lockWalletByUserId(
    client: PoolClient,
    userId: string
): Promise<WalletBalance | undefined> {
    const result = await client.query<WalletBalance>(
        `SELECT wallet_id, balance_credits FROM transit_wallets WHERE user_id = $1 FOR UPDATE`,
        [userId]
    );
    return result.rows[0];
}

export async function deductWalletCredit(client: PoolClient, walletId: string): Promise<void> {
    await client.query(
        `UPDATE transit_wallets SET balance_credits = balance_credits - 1, last_updated = now()
         WHERE wallet_id = $1`,
        [walletId]
    );
}

export async function insertCreditTransaction(
    client: PoolClient,
    walletId: string,
    tripId: string,
    fareNaira: number,
    at?: Date // when the card was tapped; default: now
): Promise<void> {
    await client.query(
        `INSERT INTO credit_transactions (wallet_id, amount, type, reference, value_naira, created_at)
         VALUES ($1, -1, 'boarding_deduction', $2, $3, COALESCE($4::timestamptz, now()))`,
        [walletId, tripId, -fareNaira, at ?? null]
    );
}

export type TripBoarding = Pick<BoardingEvent, 'event_id' | 'boarded_at'>;

/**
 * The student's boarding on this trip, if any. A trip holds at most one boarding per
 * account: whichever card or phone they tap, and however often, the first one stands.
 */
export async function findBoardingOnTrip(
    client: PoolClient,
    tripId: string,
    studentId: string
): Promise<TripBoarding | undefined> {
    const result = await client.query<TripBoarding>(
        `SELECT event_id, boarded_at
         FROM boarding_events
         WHERE trip_id = $1 AND student_id = $2
         ORDER BY boarded_at
         LIMIT 1`,
        [tripId, studentId]
    );
    return result.rows[0];
}

/** How many students are aboard right now (boarded, not yet alighted). */
export async function countOnboard(tripId: string): Promise<number> {
    const result = await query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM boarding_events
         WHERE trip_id = $1 AND alighted_at IS NULL`,
        [tripId]
    );
    return result.rows[0].count;
}

/**
 * A student's own boarding history, newest first, with the trip context (vehicle,
 * driver, route) needed to account for each credit spent. LEFT JOIN on routes:
 * a trip can legitimately have no route assigned.
 */
export async function findTripHistoryByStudent(studentId: string, limit = 100): Promise<StudentTripRow[]> {
    const result = await query<StudentTripRow>(
        `SELECT be.event_id, be.trip_id, be.boarded_at, be.alighted_at,
                t.status AS trip_status,
                v.plate_number, v.vehicle_type,
                r.route_name,
                COALESCE(d.full_name, d.username) AS driver_name
         FROM boarding_events be
         JOIN trips t ON t.trip_id = be.trip_id
         JOIN vehicles v ON v.vehicle_id = t.vehicle_id
         JOIN users d ON d.user_id = t.driver_id
         LEFT JOIN routes r ON r.route_id = t.route_id
         WHERE be.student_id = $1
         ORDER BY be.boarded_at DESC
         LIMIT $2`,
        [studentId, limit]
    );
    return result.rows;
}

export type NewBoardingEvent = Pick<BoardingEvent, 'event_id' | 'boarded_at'>;

export async function insertBoardingEvent(
    client: PoolClient,
    tripId: string,
    userId: string,
    credentialId: string,
    latitude: number | null,
    longitude: number | null,
    at?: Date // when the card was tapped; default: now
): Promise<NewBoardingEvent> {
    const result = await client.query<NewBoardingEvent>(
        `INSERT INTO boarding_events (trip_id, student_id, credential_id, latitude, longitude, boarded_at)
         VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, now()))
         RETURNING event_id, boarded_at`,
        [tripId, userId, credentialId, latitude, longitude, at ?? null]
    );
    return result.rows[0];
}

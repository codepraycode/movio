import { query } from '../../config/db';
import type { ComplaintStatus, CreditTransactionType } from '../../types';

// Boardings on simulated trips (dashboard simulator) are left out of every report.
const REAL_TRIP = `trip_id IN (SELECT trip_id FROM trips WHERE NOT is_simulated)`;

export interface BoardingBucket {
    day: string;
    hour: number;
    boardings: number;
}

/** Boardings by Nigerian calendar day and hour of day. */
export async function boardingBuckets(since: Date): Promise<BoardingBucket[]> {
    const result = await query<BoardingBucket>(
        `SELECT to_char(boarded_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day,
                EXTRACT(HOUR FROM boarded_at AT TIME ZONE 'Africa/Lagos')::int AS hour,
                COUNT(*)::int AS boardings
         FROM boarding_events
         WHERE boarded_at >= $1 AND ${REAL_TRIP}
         GROUP BY 1, 2`,
        [since]
    );
    return result.rows;
}

export async function countRiders(since: Date): Promise<number> {
    const result = await query<{ riders: number }>(
        `SELECT COUNT(DISTINCT student_id)::int AS riders
         FROM boarding_events WHERE boarded_at >= $1 AND ${REAL_TRIP}`,
        [since]
    );
    return result.rows[0].riders;
}

export interface ComplaintCount {
    status: ComplaintStatus;
    total: number;
    naming_a_trip: number;
}

// Account-deletion requests share the table but aren't about the transport service.
export async function complaintCounts(since: Date): Promise<ComplaintCount[]> {
    const result = await query<ComplaintCount>(
        `SELECT status, COUNT(*)::int AS total, COUNT(trip_id)::int AS naming_a_trip
         FROM complaints
         WHERE category = 'complaint' AND created_at >= $1
         GROUP BY status`,
        [since]
    );
    return result.rows;
}

export async function countRegisteredUnits(): Promise<number> {
    const result = await query<{ units: number }>(
        `SELECT COUNT(*)::int AS units FROM taptrace_devices WHERE status = 'registered'`
    );
    return result.rows[0].units;
}

export interface MoneyBucket {
    day: string;
    type: CreditTransactionType;
    entries: number;
    credits: number; // signed: boardings are negative
    naira: number; // signed the same way
    valued_at_todays_fare: number; // rows made before the fare was recorded
}

// A row without value_naira is older than that column: value it at today's fare.
export async function moneyBuckets(since: Date, fareNaira: number): Promise<MoneyBucket[]> {
    const result = await query<MoneyBucket>(
        `SELECT to_char(created_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day,
                type,
                COUNT(*)::int AS entries,
                SUM(amount)::int AS credits,
                SUM(COALESCE(value_naira, amount * $2::int))::int AS naira,
                COUNT(*) FILTER (WHERE value_naira IS NULL)::int AS valued_at_todays_fare
         FROM credit_transactions ct
         WHERE created_at >= $1
           -- a boarding charge stores its trip id in reference: skip simulated trips
           AND NOT EXISTS (SELECT 1 FROM trips t
                           WHERE t.trip_id::text = ct.reference AND t.is_simulated)
         GROUP BY 1, 2`,
        [since, fareNaira]
    );
    return result.rows;
}

export interface RouteRevenue {
    route_name: string;
    rides: number;
    value_naira: number;
}

// A boarding deduction stores its trip id in `reference`.
export async function revenueByRoute(since: Date, fareNaira: number): Promise<RouteRevenue[]> {
    const result = await query<RouteRevenue>(
        `SELECT COALESCE(r.route_name, 'No route') AS route_name,
                COUNT(*)::int AS rides,
                -SUM(COALESCE(ct.value_naira, ct.amount * $2::int))::int AS value_naira
         FROM credit_transactions ct
         JOIN trips t ON t.trip_id::text = ct.reference
         LEFT JOIN routes r ON r.route_id = t.route_id
         WHERE ct.type = 'boarding_deduction' AND ct.created_at >= $1 AND NOT t.is_simulated
         GROUP BY 1
         ORDER BY value_naira DESC`,
        [since, fareNaira]
    );
    return result.rows;
}

export interface StaffCash {
    staff_name: string;
    top_ups: number;
    credits: number;
    value_naira: number;
}

// A cash top-up stores the staff member's user id in `reference`: this is what each
// of them should be able to hand over.
export async function cashByStaff(since: Date, fareNaira: number): Promise<StaffCash[]> {
    const result = await query<StaffCash>(
        `SELECT COALESCE(u.full_name, u.username, 'Unknown account') AS staff_name,
                COUNT(*)::int AS top_ups,
                SUM(ct.amount)::int AS credits,
                SUM(COALESCE(ct.value_naira, ct.amount * $2::int))::int AS value_naira
         FROM credit_transactions ct
         LEFT JOIN users u ON u.user_id::text = ct.reference
         WHERE ct.type = 'topup_cash' AND ct.created_at >= $1
         GROUP BY u.user_id, 1
         ORDER BY value_naira DESC`,
        [since, fareNaira]
    );
    return result.rows;
}

export interface WalletTotals {
    outstanding_credits: number; // paid for and not yet ridden, right now
    wallets_with_credit: number;
    paying_accounts: number; // topped up in the period
}

export async function walletTotals(since: Date): Promise<WalletTotals> {
    const result = await query<WalletTotals>(
        `SELECT
            COALESCE(SUM(balance_credits), 0)::int AS outstanding_credits,
            COUNT(*) FILTER (WHERE balance_credits > 0)::int AS wallets_with_credit,
            (SELECT COUNT(DISTINCT wallet_id)::int FROM credit_transactions
             WHERE type IN ('topup_app', 'topup_cash') AND created_at >= $1) AS paying_accounts
         FROM transit_wallets`,
        [since]
    );
    return result.rows[0];
}

// ---- Users ----

// "Passengers" are ordinary accounts: not drivers, desk staff or admins.
const PASSENGER = `role = 'user' AND NOT is_admin`;

export interface AccountCounts {
    accounts: number; // every account, now
    new_accounts: number; // signed up in the period
    passengers: number;
    drivers: number;
    transport_personnel: number;
    admins: number;
    profiles_complete: number; // passengers who added a name and a matric number
}

export async function accountCounts(since: Date): Promise<AccountCounts> {
    const result = await query<AccountCounts>(
        `SELECT COUNT(*)::int AS accounts,
                COUNT(*) FILTER (WHERE created_at >= $1)::int AS new_accounts,
                COUNT(*) FILTER (WHERE ${PASSENGER})::int AS passengers,
                COUNT(*) FILTER (WHERE role = 'driver')::int AS drivers,
                COUNT(*) FILTER (WHERE role = 'transport_personnel')::int AS transport_personnel,
                COUNT(*) FILTER (WHERE is_admin)::int AS admins,
                COUNT(*) FILTER (WHERE ${PASSENGER}
                                   AND full_name IS NOT NULL AND matric_no IS NOT NULL)::int
                    AS profiles_complete
         FROM users`,
        [since]
    );
    return result.rows[0];
}

export interface PassengerProgress {
    signed_up: number;
    with_card: number; // an active card linked now
    topped_up: number; // at least one top-up, ever
    rode: number; // at least one real boarding, ever
}

/**
 * How far passenger accounts have got, all time. Each step is counted on its own
 * (a desk top-up can come before a card), so they are shares of sign-ups, not a
 * strict funnel.
 */
export async function passengerProgress(): Promise<PassengerProgress> {
    const result = await query<PassengerProgress>(
        `WITH p AS (SELECT user_id FROM users WHERE ${PASSENGER})
         SELECT
            (SELECT COUNT(*) FROM p)::int AS signed_up,
            (SELECT COUNT(DISTINCT n.user_id) FROM nfc_credentials n
             JOIN p ON p.user_id = n.user_id WHERE n.is_active)::int AS with_card,
            (SELECT COUNT(DISTINCT w.user_id) FROM transit_wallets w
             JOIN p ON p.user_id = w.user_id
             JOIN credit_transactions ct ON ct.wallet_id = w.wallet_id
             WHERE ct.type IN ('topup_app', 'topup_cash'))::int AS topped_up,
            (SELECT COUNT(DISTINCT b.student_id) FROM boarding_events b
             JOIN p ON p.user_id = b.student_id WHERE b.${REAL_TRIP})::int AS rode`
    );
    return result.rows[0];
}

export interface RiderCounts {
    riders: number; // boarded at least once in the period
    repeat_riders: number; // boarded on two or more different days in the period
    first_time_riders: number; // their first boarding ever was in the period
    boardings: number;
}

export async function riderCounts(since: Date): Promise<RiderCounts> {
    const result = await query<RiderCounts>(
        `WITH r AS (
            SELECT student_id,
                   COUNT(DISTINCT (boarded_at AT TIME ZONE 'Africa/Lagos')::date) AS days,
                   COUNT(*) AS boardings
            FROM boarding_events
            WHERE boarded_at >= $1 AND ${REAL_TRIP}
            GROUP BY student_id
         ), firsts AS (
            SELECT student_id, MIN(boarded_at) AS first_at
            FROM boarding_events WHERE ${REAL_TRIP}
            GROUP BY student_id
         )
         SELECT COUNT(*)::int AS riders,
                COUNT(*) FILTER (WHERE days >= 2)::int AS repeat_riders,
                (SELECT COUNT(*) FROM firsts WHERE first_at >= $1)::int AS first_time_riders,
                COALESCE(SUM(boardings), 0)::int AS boardings
         FROM r`,
        [since]
    );
    return result.rows[0];
}

export interface UserDay {
    day: string;
    new_accounts: number;
    riders: number; // different people who boarded that day
}

export async function userDays(since: Date): Promise<UserDay[]> {
    const result = await query<UserDay>(
        `WITH signups AS (
            SELECT to_char(created_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day,
                   COUNT(*)::int AS n
            FROM users WHERE created_at >= $1 GROUP BY 1
         ), riders AS (
            SELECT to_char(boarded_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day,
                   COUNT(DISTINCT student_id)::int AS n
            FROM boarding_events WHERE boarded_at >= $1 AND ${REAL_TRIP} GROUP BY 1
         )
         SELECT day, COALESCE(s.n, 0) AS new_accounts, COALESCE(r.n, 0) AS riders
         FROM signups s FULL JOIN riders r USING (day)`,
        [since]
    );
    return result.rows;
}

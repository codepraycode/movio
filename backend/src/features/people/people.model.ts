import { query } from '../../config/db';
import type { UserRole } from '../../types';

// Boardings on simulated trips (dashboard simulator) never count as real use.
const REAL_BOARDING = `trip_id IN (SELECT trip_id FROM trips WHERE NOT is_simulated)`;

// "Passengers" are ordinary accounts: not drivers, desk staff or admins.
const PASSENGER = `u.role = 'user' AND NOT u.is_admin`;

// The list's filters map to fixed SQL; nothing typed by the caller is put in the text.
export const KINDS = {
    all: 'true',
    passenger: PASSENGER,
    driver: `u.role = 'driver'`,
    transport_personnel: `u.role = 'transport_personnel'`,
    admin: `u.is_admin`,
} as const;
export type PersonKind = keyof typeof KINDS;

const HAS_CARD = `EXISTS (SELECT 1 FROM nfc_credentials c WHERE c.user_id = u.user_id AND c.is_active)`;
const HAS_TOPPED_UP = `EXISTS (SELECT 1 FROM credit_transactions ct
    JOIN transit_wallets w ON w.wallet_id = ct.wallet_id
    WHERE w.user_id = u.user_id AND ct.type IN ('topup_app', 'topup_cash'))`;
const HAS_BOARDED = `EXISTS (SELECT 1 FROM boarding_events be
    WHERE be.student_id = u.user_id AND be.${REAL_BOARDING})`;

export const STAGES = {
    all: 'true',
    no_card: `NOT ${HAS_CARD}`,
    no_topup: `NOT ${HAS_TOPPED_UP}`,
    never_boarded: `NOT ${HAS_BOARDED}`,
} as const;
export type PersonStage = keyof typeof STAGES;

export interface JoinTotals {
    accounts: number; // every account, now
    joined: number; // in the period
    joined_before: number | null; // in the period of the same length just before it
}

export async function joinTotals(since: Date, before: Date | null): Promise<JoinTotals> {
    const result = await query<JoinTotals>(
        `SELECT COUNT(*)::int AS accounts,
                COUNT(*) FILTER (WHERE created_at >= $1)::int AS joined,
                CASE WHEN $2::timestamptz IS NULL THEN NULL
                     ELSE COUNT(*) FILTER (WHERE created_at >= $2 AND created_at < $1)::int
                END AS joined_before
         FROM users`,
        [since, before]
    );
    return result.rows[0];
}

export interface JoinerKinds {
    passengers: number;
    drivers: number;
    transport_personnel: number;
    admins: number;
}

export async function joinerKinds(since: Date): Promise<JoinerKinds> {
    const result = await query<JoinerKinds>(
        `SELECT COUNT(*) FILTER (WHERE ${PASSENGER})::int AS passengers,
                COUNT(*) FILTER (WHERE u.role = 'driver')::int AS drivers,
                COUNT(*) FILTER (WHERE u.role = 'transport_personnel')::int AS transport_personnel,
                COUNT(*) FILTER (WHERE u.is_admin)::int AS admins
         FROM users u WHERE u.created_at >= $1`,
        [since]
    );
    return result.rows[0];
}

export interface JoinerProgress {
    passengers: number; // passengers who joined in the period
    profile_complete: number; // added a name and a matric number
    with_card: number;
    topped_up: number;
    boarded: number;
    median_days_to_first_ride: number | null; // joining to first boarding, of those who rode
}

/** Where the passengers who joined in the period have got to, as of now. */
export async function joinerProgress(since: Date): Promise<JoinerProgress> {
    const result = await query<JoinerProgress>(
        `WITH p AS (
            SELECT u.user_id, u.created_at, u.full_name, u.matric_no,
                   ${HAS_CARD} AS has_card,
                   ${HAS_TOPPED_UP} AS topped_up,
                   (SELECT MIN(boarded_at) FROM boarding_events be
                    WHERE be.student_id = u.user_id AND be.${REAL_BOARDING}) AS first_ride
            FROM users u
            WHERE ${PASSENGER} AND u.created_at >= $1
         )
         SELECT COUNT(*)::int AS passengers,
                COUNT(*) FILTER (WHERE full_name IS NOT NULL AND matric_no IS NOT NULL)::int
                    AS profile_complete,
                COUNT(*) FILTER (WHERE has_card)::int AS with_card,
                COUNT(*) FILTER (WHERE topped_up)::int AS topped_up,
                COUNT(first_ride)::int AS boarded,
                ROUND((percentile_cont(0.5) WITHIN GROUP (
                    ORDER BY EXTRACT(EPOCH FROM first_ride - created_at) / 86400
                ))::numeric, 1)::float AS median_days_to_first_ride
         FROM p`,
        [since]
    );
    return result.rows[0];
}

export async function joinsPerDay(since: Date): Promise<{ day: string; joined: number }[]> {
    const result = await query<{ day: string; joined: number }>(
        `SELECT to_char(created_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day,
                COUNT(*)::int AS joined
         FROM users WHERE created_at >= $1
         GROUP BY 1`,
        [since]
    );
    return result.rows;
}

export interface PersonRow {
    user_id: string;
    username: string;
    full_name: string | null;
    email: string;
    matric_no: string | null;
    phone: string | null;
    role: UserRole;
    is_admin: boolean;
    joined_at: Date;
    has_card: boolean;
    balance_credits: number;
    top_ups: number;
    boardings: number;
    last_boarded_at: Date | null;
}

export interface PeopleFilter {
    since: Date;
    search: string | null;
    kind: PersonKind;
    stage: PersonStage;
    limit: number;
    offset: number;
}

/** One page of accounts, newest first, with the total that match. */
export async function listPeople(
    filter: PeopleFilter
): Promise<{ total: number; rows: PersonRow[] }> {
    const result = await query<PersonRow & { total: number }>(
        `SELECT u.user_id, u.username, u.full_name, u.email, u.matric_no, u.phone,
                u.role, u.is_admin, u.created_at AS joined_at,
                ${HAS_CARD} AS has_card,
                COALESCE(w.balance_credits, 0)::int AS balance_credits,
                (SELECT COUNT(*)::int FROM credit_transactions ct
                 WHERE ct.wallet_id = w.wallet_id AND ct.type IN ('topup_app', 'topup_cash')) AS top_ups,
                b.boardings, b.last_boarded_at,
                COUNT(*) OVER ()::int AS total
         FROM users u
         LEFT JOIN transit_wallets w ON w.user_id = u.user_id
         LEFT JOIN LATERAL (
            SELECT COUNT(*)::int AS boardings, MAX(boarded_at) AS last_boarded_at
            FROM boarding_events be
            WHERE be.student_id = u.user_id AND be.${REAL_BOARDING}
         ) b ON true
         WHERE u.created_at >= $1
           AND ($2::text IS NULL
                OR u.username ILIKE $2 OR u.email ILIKE $2
                OR u.full_name ILIKE $2 OR u.matric_no ILIKE $2 OR u.phone ILIKE $2)
           AND ${KINDS[filter.kind]}
           AND ${STAGES[filter.stage]}
         ORDER BY u.created_at DESC, u.user_id
         LIMIT $3 OFFSET $4`,
        [filter.since, filter.search ? `%${filter.search}%` : null, filter.limit, filter.offset]
    );
    const total = result.rows[0]?.total ?? 0;
    return { total, rows: result.rows.map(({ total: _total, ...row }) => row) };
}

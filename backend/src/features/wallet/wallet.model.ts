import type { PoolClient } from 'pg';
import { query, pool } from '../../config/db';
import type { CreditTransaction, TransitWallet, User } from '../../types';

export { pool };

export type WalletTransaction = Pick<
    CreditTransaction,
    'transaction_id' | 'amount' | 'type' | 'reference' | 'created_at'
>;

/**
 * A user's credit transaction history, newest first (mobile "credit history"
 * screen). Joined through the wallet so a user can only ever read their own
 * rows; a user with no wallet simply gets an empty list.
 */
export async function findTransactionsByUserId(userId: string, limit = 100): Promise<WalletTransaction[]> {
    const result = await query<WalletTransaction>(
        `SELECT ct.transaction_id, ct.amount, ct.type, ct.reference, ct.created_at
         FROM credit_transactions ct
         JOIN transit_wallets w ON w.wallet_id = ct.wallet_id
         WHERE w.user_id = $1
         ORDER BY ct.created_at DESC
         LIMIT $2`,
        [userId, limit]
    );
    return result.rows;
}

export type WalletBalance = Pick<TransitWallet, 'wallet_id' | 'user_id' | 'balance_credits'>;

export async function findWalletByUserId(userId: string): Promise<WalletBalance | undefined> {
    const result = await query<WalletBalance>(
        `SELECT wallet_id, user_id, balance_credits FROM transit_wallets WHERE user_id = $1`,
        [userId]
    );
    return result.rows[0];
}

export async function creditWallet(client: PoolClient, walletId: string, amount: number): Promise<number> {
    const result = await client.query<Pick<TransitWallet, 'balance_credits'>>(
        `UPDATE transit_wallets SET balance_credits = balance_credits + $1, last_updated = now()
         WHERE wallet_id = $2
         RETURNING balance_credits`,
        [amount, walletId]
    );
    return result.rows[0].balance_credits;
}

export type NewTopupTransaction = { transaction_id: string; created_at: Date };

export async function insertTopupTransaction(
    client: PoolClient,
    walletId: string,
    amount: number,
    performedBy: string,
    valueNaira: number
): Promise<NewTopupTransaction> {
    const result = await client.query<NewTopupTransaction>(
        `INSERT INTO credit_transactions (wallet_id, amount, type, reference, value_naira)
         VALUES ($1, $2, 'topup_cash', $3, $4)
         RETURNING transaction_id, created_at`,
        [walletId, amount, performedBy, valueNaira]
    );
    return result.rows[0];
}

// -- Website (no-login) Paystack top-up -------------------------------------

// account_name: the first word of the full name, or the username.
export type IdentifiedUser = Pick<User, 'user_id'> & { account_name: string };

/** What to search for in each column; null means "don't search this one". */
export interface AccountSearch {
    username: string | null;
    email: string | null;
    matricNo: string | null;
}

/**
 * Accounts matching a top-up identifier. Returns ONLY user_id / account_name —
 * never email, balance, matric number, or anything else, since this is reachable
 * with no auth (the name is shown back purely to confirm "you're topping up the
 * right person"). Up to two rows, so the caller can tell "found" from "ambiguous".
 * A null parameter matches nothing, because `column = NULL` is never true in SQL.
 */
export async function findUsersByIdentifier(search: AccountSearch): Promise<IdentifiedUser[]> {
    const result = await query<IdentifiedUser>(
        `SELECT user_id, split_part(COALESCE(full_name, username), ' ', 1) AS account_name
         FROM users WHERE username = $1 OR email = $2 OR matric_no = $3
         LIMIT 2`,
        [search.username, search.email, search.matricNo]
    );
    return result.rows;
}

/** Confirmation-name lookup by user_id (used after Paystack verify echoes back the account). */
export async function findUserBasicById(userId: string): Promise<IdentifiedUser | undefined> {
    const result = await query<IdentifiedUser>(
        `SELECT user_id, split_part(COALESCE(full_name, username), ' ', 1) AS account_name
         FROM users WHERE user_id = $1`,
        [userId]
    );
    return result.rows[0];
}

/** Idempotency guard (belt-and-braces alongside the DB partial unique index). */
export async function findTopupByReference(reference: string): Promise<{ transaction_id: string } | undefined> {
    const result = await query<{ transaction_id: string }>(
        `SELECT transaction_id FROM credit_transactions WHERE type = 'topup_app' AND reference = $1`,
        [reference]
    );
    return result.rows[0];
}

/** Same shape as insertTopupTransaction but type = 'topup_app', reference = the Paystack reference. */
export async function insertAppTopupTransaction(
    client: PoolClient,
    walletId: string,
    credits: number,
    reference: string,
    paidNaira: number
): Promise<NewTopupTransaction> {
    const result = await client.query<NewTopupTransaction>(
        `INSERT INTO credit_transactions (wallet_id, amount, type, reference, value_naira)
         VALUES ($1, $2, 'topup_app', $3, $4)
         RETURNING transaction_id, created_at`,
        [walletId, credits, reference, paidNaira]
    );
    return result.rows[0];
}

import { randomUUID } from 'node:crypto';
import { DatabaseError } from 'pg';
import * as walletModel from './wallet.model';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors';
import { getFareNaira } from '../settings/settings.service';
import { initializeTransaction, verifyTransaction } from '../../shared/utils/paystack';
import type { WalletBalance, WalletTransaction } from './wallet.model';
import type { InitiateAppTopupResult, TopupCashResult, VerifyAppTopupResult } from './wallet.types';

/** A user's own credit transaction history, newest first. */
export async function getTransactionHistory(userId: string): Promise<WalletTransaction[]> {
    return walletModel.findTransactionsByUserId(userId);
}

/**
 * The logged-in student's own wallet balance (credits = number of trips they can
 * still board). Read-only; used by the mobile app's Transit Credit display.
 */
export async function getWalletBalance(userId: string): Promise<WalletBalance> {
    const wallet = await walletModel.findWalletByUserId(userId);
    if (!wallet) {
        throw new NotFoundError('Wallet not found for this user');
    }
    return wallet;
}

/**
 * Transport Personnel take physical cash from a student and credit their
 * wallet here. `performedBy` (the staff member's own user_id) is stored as
 * the transaction's `reference` - same idea as boarding storing `trip_id`
 * in `reference` for a deduction - so a top-up can always be traced to who processed it.
 */
export async function topupCash(userId: string, amount: number, performedBy: string): Promise<TopupCashResult> {
    const wallet = await walletModel.findWalletByUserId(userId);
    if (!wallet) {
        throw new NotFoundError('Wallet not found for this user');
    }

    const cashNaira = amount * (await getFareNaira()); // the money the desk should hold
    const client = await walletModel.pool.connect();
    try {
        await client.query('BEGIN');

        const balance_credits = await walletModel.creditWallet(client, wallet.wallet_id, amount);
        const transaction = await walletModel.insertTopupTransaction(
            client,
            wallet.wallet_id,
            amount,
            performedBy,
            cashNaira
        );

        await client.query('COMMIT');

        return {
            wallet_id: wallet.wallet_id,
            user_id: userId,
            balance_credits,
            transaction_id: transaction.transaction_id,
            amount,
            created_at: transaction.created_at,
        };
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

/**
 * Decides which column(s) a typed identifier may match, from its shape. This
 * matters because money follows the answer and matric numbers are unverified
 * free text: an email must only ever match an email.
 *   "@ada_obi"        -> username
 *   "ada@example.com" -> email
 *   anything else     -> username or matric number
 */
function toAccountSearch(identifier: string): walletModel.AccountSearch {
    if (identifier.startsWith('@')) {
        return { username: identifier.slice(1).toLowerCase(), email: null, matricNo: null };
    }
    if (identifier.includes('@')) {
        return { username: null, email: identifier.toLowerCase(), matricNo: null };
    }
    return { username: identifier.toLowerCase(), email: null, matricNo: identifier.toUpperCase() };
}

/**
 * Website (no-login) Transit Credit top-up — step 1.
 * A visitor identifies an account by username, matric number or email and pays via
 * Paystack under their own email (`payerEmail`). Nothing is written to the DB here — only Paystack knows about the
 * transaction until verifyAppTopup confirms it succeeded. We return only a
 * short name for confirmation, never balance or any other account detail.
 */
export async function initiateAppTopup(
    identifier: string,
    amountNaira: number,
    payerEmail: string
): Promise<InitiateAppTopupResult> {
    const fare = await getFareNaira();
    const credits = Math.floor(amountNaira / fare);
    if (credits < 1) {
        throw new BadRequestError(
            `Amount too small — one Transit Credit costs ₦${fare}, so the minimum top-up is ₦${fare}.`
        );
    }

    const matches = await walletModel.findUsersByIdentifier(toAccountSearch(identifier.trim()));
    if (matches.length === 0) {
        throw new NotFoundError('No account found for that username, matric number or email');
    }
    // Never guess whose wallet gets the money.
    if (matches.length > 1) {
        throw new ConflictError(
            "That matches more than one account. Enter the account's email instead."
        );
    }
    const [user] = matches;

    // Charge for whole credits only: an amount that isn't a multiple of the fare must
    // not take money that buys nothing.
    const chargeNaira = credits * fare;
    const reference = `movio_topup_${randomUUID()}`;
    const { access_code } = await initializeTransaction({
        email: payerEmail,
        amountKobo: chargeNaira * 100,
        reference,
        metadata: { user_id: user.user_id, credits },
    });

    return {
        access_code,
        reference,
        account_name: user.account_name,
        credits,
        amount_naira: chargeNaira,
    };
}

/**
 * Website (no-login) Transit Credit top-up — step 2.
 * Called after the Paystack popup reports success. We re-verify server-side
 * (never trust the frontend callback) and only credit on a real 'success',
 * exactly once (idempotent — a page refresh / retry won't double-credit).
 */
export async function verifyAppTopup(reference: string): Promise<VerifyAppTopupResult> {
    const payment = await verifyTransaction(reference);
    if (payment.status !== 'success') {
        throw new BadRequestError('Payment was not completed. No credits were added.');
    }

    // Recompute credits from the amount actually charged (kobo → naira →
    // credits) rather than trusting the client — the source of truth is what
    // Paystack says was paid, so a tampered client can't inflate the count.
    const amountNaira = payment.amount / 100;
    const credits = Math.floor(amountNaira / (await getFareNaira()));
    if (credits < 1) {
        throw new BadRequestError('Paid amount was too small to buy a Transit Credit.');
    }

    // Whose wallet to credit comes from the metadata we attached at initialize
    // time and Paystack echoed back on verify — not from anything the client sent.
    const userId = payment.metadata?.user_id;
    if (!userId) {
        throw new BadRequestError('Payment is missing account metadata and cannot be applied.');
    }

    const user = await walletModel.findUserBasicById(userId);
    if (!user) {
        throw new NotFoundError('Could not match this payment to an account');
    }

    const existing = await walletModel.findTopupByReference(reference);
    if (existing) {
        // Already credited (idempotency) — return the current balance, don't add again.
        const wallet = await walletModel.findWalletByUserId(user.user_id);
        return {
            credits_added: 0,
            balance_credits: wallet?.balance_credits ?? 0,
            account_name: user.account_name,
        };
    }

    const wallet = await walletModel.findWalletByUserId(user.user_id);
    if (!wallet) {
        throw new NotFoundError('Wallet not found for this account');
    }

    const client = await walletModel.pool.connect();
    try {
        await client.query('BEGIN');
        const balance_credits = await walletModel.creditWallet(client, wallet.wallet_id, credits);
        await walletModel.insertAppTopupTransaction(
            client,
            wallet.wallet_id,
            credits,
            reference,
            Math.round(amountNaira)
        );
        await client.query('COMMIT');
        return { credits_added: credits, balance_credits, account_name: user.account_name };
    } catch (err) {
        await client.query('ROLLBACK');
        // A concurrent duplicate verify can lose the race to the partial unique
        // index (23505). Treat that as "already credited", not an error.
        if (err instanceof DatabaseError && err.code === '23505') {
            const balance = await walletModel.findWalletByUserId(user.user_id);
            return {
                credits_added: 0,
                balance_credits: balance?.balance_credits ?? 0,
                account_name: user.account_name,
            };
        }
        throw err;
    } finally {
        client.release();
    }
}

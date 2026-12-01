/**
 * Website Transit Credit top-up — talks to the backend's no-login Paystack
 * endpoints. Deposit-only by design: we identify the account by username/matric/email
 * and only ever get a short account name back (never a balance or history).
 */
import { getJson, postJson } from './backend'

export const PAYSTACK_PUBLIC_KEY = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY as string | undefined

/** ₦ per Transit Credit, set on the admin dashboard. Asked for, never assumed:
 *  the page must show the price the backend will actually charge. */
export async function fetchFare(signal?: AbortSignal): Promise<number> {
    return (await getJson<{ fare_naira: number }>('/wallet/fare', signal)).fare_naira
}

export interface InitiateTopupResult {
    access_code: string
    reference: string
    account_name: string
    credits: number
    amount_naira: number // what Paystack will charge: whole credits only
}

export interface VerifyTopupResult {
    credits_added: number
    balance_credits: number
    account_name: string
}

/** `payerEmail` is the person paying (for Paystack's receipt), not the account's. */
export function initiateTopup(
    identifier: string,
    amountNaira: number,
    payerEmail: string,
): Promise<InitiateTopupResult> {
    return postJson<InitiateTopupResult>('/wallet/topup-app/initiate', {
        identifier: identifier.trim(),
        amount_naira: amountNaira,
        payer_email: payerEmail.trim(),
    })
}

export function verifyTopup(reference: string): Promise<VerifyTopupResult> {
    return postJson<VerifyTopupResult>('/wallet/topup-app/verify', { reference })
}

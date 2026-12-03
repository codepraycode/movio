import { randomBytes } from 'crypto';
import * as phoneModel from './phone.model';
import { NotFoundError, UnauthorizedError } from '../../shared/errors';

// A phone that can act as a card (Android HCE) shows the reader a new random UID on
// every tap, so the UID can't name the person. Instead the phone answers the reader
// with this token (firmware: SELECT of MovIO's application ID). Format: "P" + 32
// uppercase hex = 16 random bytes. A card UID is hex only, so it never starts with P.
//
// TODO: the token is fixed, so it is as strong as a card UID: anyone who reads it from
// an unlocked phone held close could copy it. Next step: challenge-response (the reader
// sends a random number, the phone answers with an HMAC, the backend checks it).
export const PHONE_TOKEN_PATTERN = /^P[0-9A-F]{32}$/;

export function newPhoneToken(): string {
    return 'P' + randomBytes(16).toString('hex').toUpperCase();
}

/** What the app sees about its account's phone. The token itself is never shown again. */
export interface PhoneStatus {
    linked: boolean;
    linked_at: Date | null;
    token_hint: string | null; // last 8 characters: lets the app tell "this phone" from another
}

/** The token is returned only here, once, to the phone that is being linked. */
export interface LinkedPhone extends PhoneStatus {
    token: string;
}

function statusOf(row: phoneModel.PhoneRow | undefined): PhoneStatus {
    return {
        linked: !!row,
        linked_at: row?.registered_at ?? null,
        token_hint: row ? row.nfc_uid.slice(-8) : null,
    };
}

export async function getPhone(userId: string): Promise<PhoneStatus> {
    return statusOf(await phoneModel.findActivePhone(userId));
}

export async function linkPhone(userId: string): Promise<LinkedPhone> {
    const row = await phoneModel.replacePhone(userId, newPhoneToken());
    if (!row) throw new UnauthorizedError('This account no longer exists');
    return { ...statusOf(row), token: row.nfc_uid };
}

export async function unlinkPhone(userId: string): Promise<PhoneStatus> {
    if (!(await phoneModel.unlinkPhone(userId))) {
        throw new NotFoundError('No phone is linked to this account');
    }
    return statusOf(undefined);
}

/**
 * Everything that boards on this account, for the app's "Ways to board" screen.
 * Neither identifier is returned whole: a card shows its last 4 characters (enough
 * for the student to tell cards apart), a phone its usual 8-character hint (the app
 * compares it with the token it holds to say "this phone").
 */
export interface MyCredentials {
    card: { uid_hint: string; linked_at: Date } | null;
    phone: PhoneStatus;
}

export async function getMyCredentials(userId: string): Promise<MyCredentials> {
    const rows = await phoneModel.findActiveCredentials(userId);
    const card = rows.find((r) => r.credential_type === 'mifare_card');
    const phone = rows.find((r) => r.credential_type === 'hce_phone');
    return {
        card: card ? { uid_hint: card.nfc_uid.slice(-4), linked_at: card.registered_at } : null,
        phone: statusOf(phone && { ...phone, credential_id: '' }),
    };
}

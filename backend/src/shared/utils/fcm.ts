/**
 * Firebase Cloud Messaging (FCM) HTTP v1 sender - no new dependency.
 *
 * How sending works (the "why" for the defence):
 *  1. Google trusts our server through a SERVICE ACCOUNT key (FCM_SERVICE_ACCOUNT_JSON).
 *  2. We sign a short JWT with that key's private key (RS256, the jsonwebtoken package we
 *     already use for logins) and swap it at Google's token endpoint for an OAuth access
 *     token, valid ~1 hour. We cache it and swap again a few minutes before it runs out.
 *  3. Each message is one POST to fcm.googleapis.com/v1/projects/<project>/messages:send
 *     with that access token. FCM delivers it to the phone, even when the app is closed.
 *
 * Unset key = sending is off (isPushEnabled() false); taps are not affected.
 */
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.config';
import { logger } from './logger';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const SEND_TIMEOUT_MS = 8_000;

interface ServiceAccount {
    project_id: string;
    client_email: string;
    private_key: string;
}

let account: ServiceAccount | null | undefined; // undefined = not read yet, null = off / unreadable
let accessToken: { value: string; expiresAt: number } | undefined;

/** Reads the key once. Accepts raw JSON or base64 of it (easier to paste into Render). */
function serviceAccount(): ServiceAccount | null {
    if (account !== undefined) return account;
    const raw = env.FCM_SERVICE_ACCOUNT_JSON.trim();
    if (!raw) return (account = null);
    try {
        const text = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
        const parsed = JSON.parse(text) as Partial<ServiceAccount>;
        if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
            throw new Error('missing project_id, client_email or private_key');
        }
        account = parsed as ServiceAccount;
    } catch (err) {
        // Never log the value itself: it is a private key.
        logger.error(`FCM_SERVICE_ACCOUNT_JSON is not a usable service-account key: ${(err as Error).message}`);
        account = null;
    }
    return account;
}

export function isPushEnabled(): boolean {
    return serviceAccount() !== null;
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
    // Reuse the token until 5 minutes before it expires.
    if (accessToken && accessToken.expiresAt - 5 * 60_000 > Date.now()) return accessToken.value;

    const now = Math.floor(Date.now() / 1000);
    const assertion = jwt.sign(
        { iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 },
        sa.private_key,
        { algorithm: 'RS256' }
    );
    const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Google token endpoint answered ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    accessToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return accessToken.value;
}

export interface PushMessage {
    title: string;
    body: string;
    /** Read by the app (e.g. to refresh the wallet). FCM only allows string values. */
    data: Record<string, string>;
}

/**
 * 'sent', 'gone' (the phone uninstalled the app or the token was replaced: delete it)
 * or 'failed' (anything else: logged, tried again next tap).
 */
export type SendOutcome = 'sent' | 'gone' | 'failed';

export async function sendPush(token: string, message: PushMessage): Promise<SendOutcome> {
    const sa = serviceAccount();
    if (!sa) return 'failed';
    try {
        const res = await fetch(
            `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${await getAccessToken(sa)}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    message: {
                        token,
                        notification: { title: message.title, body: message.body },
                        data: message.data,
                        // High priority: a boarding result is time-sensitive (wakes a dozing phone).
                        android: { priority: 'HIGH' },
                    },
                }),
                signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
            }
        );
        if (res.ok) return 'sent';
        const text = await res.text();
        // FCM answers 404 + UNREGISTERED for a token that no longer exists.
        if (res.status === 404 || text.includes('UNREGISTERED')) return 'gone';
        if (res.status === 401) accessToken = undefined; // fetch a fresh token next time
        logger.warn(`FCM send failed: ${res.status} ${text.slice(0, 200)}`);
        return 'failed';
    } catch (err) {
        logger.warn(`FCM send failed: ${(err as Error).message}`);
        return 'failed';
    }
}

import * as pushModel from './push.model';
import { isPushEnabled, sendPush, type PushMessage } from '../../shared/utils/fcm';
import { logger } from '../../shared/utils/logger';
import type { BoardingResult } from '../boarding/boarding.types';

function credits(n: number | undefined): string {
    if (n === undefined) return '';
    return `${n} credit${n === 1 ? '' : 's'} left`;
}

/** The words the student reads on the phone, for each outcome of a tap. */
export function boardingMessage(
    result: BoardingResult,
    tripId: string,
    plate: string | undefined
): PushMessage | undefined {
    const how = result.credential_type === 'hce_phone' ? 'phone' : 'card';
    const on = plate ? ` · ${plate}` : '';
    const data = {
        type: 'boarding',
        result: result.action ?? result.reason ?? 'unknown',
        trip_id: tripId,
        balance: result.balance_credits === undefined ? '' : String(result.balance_credits),
    };

    if (result.action === 'tap_in') {
        return {
            title: `Boarded${on}`,
            body: `1 credit used with your ${how}. ${credits(result.balance_credits)}.`,
            data,
        };
    }
    if (result.action === 'already_boarded') {
        return {
            title: `Already on this trip${on}`,
            body: `You were not charged again. ${credits(result.balance_credits)}.`,
            data,
        };
    }
    if (result.reason === 'insufficient_credits') {
        return {
            title: 'Not boarded: no credits',
            body: `Your ${how} was tapped${on}, but your wallet is empty. Add Transit Credit to ride.`,
            data,
        };
    }
    return undefined; // unknown card: no account to tell
}

/**
 * Tells the account's phones what a tap did. Never throws and never slows the tap:
 * callers don't await it (the MQTT bridge handles one record at a time).
 */
export async function notifyBoarding(
    result: BoardingResult,
    tripId: string,
    plate: string | undefined
): Promise<void> {
    if (!result.user_id || !isPushEnabled()) return;
    const message = boardingMessage(result, tripId, plate);
    if (!message) return;
    try {
        const tokens = await pushModel.findTokensOfUser(result.user_id);
        for (const token of tokens) {
            const outcome = await sendPush(token, message);
            if (outcome === 'gone') await pushModel.deleteDeadToken(token);
        }
    } catch (err) {
        logger.warn(`Boarding push not sent: ${(err as Error).message}`);
    }
}

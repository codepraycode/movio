import * as boardingModel from './boarding.model';
import { getFareNaira } from '../settings/settings.service';
import type { BoardingResult } from './boarding.types';

/**
 * The boarding rules for a tap on a TapTrace unit.
 *
 * Called by the MQTT bridge (features/taptrace/bridge.ts) for the real reader, and by
 * the HTTP endpoint that the deprecated simulators use.
 */
export async function authenticateBoarding(
    uid: string,
    tripId: string,
    latitude?: number,
    longitude?: number,
    at?: Date // when the card was tapped (a reader's own time); default: now
): Promise<BoardingResult> {
    // 1. Look up the credential
    const credential = await boardingModel.findActiveCredentialByUid(uid);
    if (!credential || !credential.is_active) {
        return { success: false, reason: 'unrecognized_or_inactive_card' };
    }

    const studentName = credential.display_name;
    const fare = await getFareNaira(); // recorded with the ride, for the finance report

    // 2. Everything that depends on the student's state happens in ONE transaction, with
    // their wallet row locked first. Two taps at once therefore take turns: the second
    // one sees what the first did (an open boarding event) instead of charging again.
    const client = await boardingModel.pool.connect();
    try {
        await client.query('BEGIN');
        const wallet = await boardingModel.lockWalletByUserId(client, credential.user_id);

        // Toggle: an open boarding event on this trip means this tap is a tap-out -
        // close it, no wallet involvement (flat fare, charged at tap-in).
        const openEvent = await boardingModel.findOpenBoardingEvent(
            client,
            tripId,
            credential.user_id
        );
        if (openEvent) {
            const closed = await boardingModel.closeBoardingEvent(client, openEvent.event_id, at);
            await client.query('COMMIT');
            return {
                success: true,
                action: 'tap_out',
                student_name: studentName,
                event_id: closed.event_id,
                alighted_at: closed.alighted_at,
            };
        }

        // Tap-in: needs at least one credit.
        if (!wallet || wallet.balance_credits <= 0) {
            await client.query('ROLLBACK');
            return { success: false, reason: 'insufficient_credits', student_name: studentName };
        }

        await boardingModel.deductWalletCredit(client, wallet.wallet_id);
        await boardingModel.insertCreditTransaction(client, wallet.wallet_id, tripId, fare, at);
        const event = await boardingModel.insertBoardingEvent(
            client,
            tripId,
            credential.user_id,
            credential.credential_id,
            latitude ?? null,
            longitude ?? null,
            at
        );

        await client.query('COMMIT');

        return {
            success: true,
            action: 'tap_in',
            student_name: studentName,
            event_id: event.event_id,
            boarded_at: event.boarded_at,
        };
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

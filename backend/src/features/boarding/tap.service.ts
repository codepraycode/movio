import type { Server } from 'socket.io';
import { authenticateBoarding } from './boarding.service';
import { countOnboard } from './boarding.model';
import { emitPassengerUpdate } from './boarding.socket';
import { getRepeatTapMs } from '../settings/settings.service';
import type { BoardingResult } from './boarding.types';

/**
 * What one tap on a TapTrace reader means. Used by the MQTT bridge (the real reader)
 * and by the dashboard simulator, so both follow exactly the same rules.
 *
 * The reader reports every physical tap. A second tap of the same card on the same
 * trip within the repeat-tap window is the same tap (the reader re-sends a card left
 * on the lid, and people tap twice by habit). Without this, authenticateBoarding()
 * would toggle the student straight back off.
 */

export type TapOutcome =
    | { kind: 'repeat'; window_seconds: number } // ignored: same card again too soon
    | { kind: 'result'; result: BoardingResult };

const lastTapAt = new Map<string, number>(); // key: trip_id + uid

export async function handleTap(
    io: Server | undefined,
    tripId: string,
    uid: string,
    lat?: number,
    lng?: number
): Promise<TapOutcome> {
    const key = `${tripId}:${uid}`;
    const repeatMs = await getRepeatTapMs();
    const now = Date.now();
    const last = lastTapAt.get(key);
    if (last !== undefined && now - last < repeatMs) {
        return { kind: 'repeat', window_seconds: repeatMs / 1000 };
    }
    lastTapAt.set(key, now);

    const result = await authenticateBoarding(uid, tripId, lat, lng);
    if (result.success && result.action) {
        emitPassengerUpdate(io, {
            trip_id: tripId,
            passenger_count: await countOnboard(tripId),
            action: result.action,
            student_name: result.student_name,
        });
    }

    // Keep the map small: forget taps older than the window.
    if (lastTapAt.size > 500) {
        for (const [k, t] of lastTapAt) if (now - t > repeatMs) lastTapAt.delete(k);
    }
    return { kind: 'result', result };
}

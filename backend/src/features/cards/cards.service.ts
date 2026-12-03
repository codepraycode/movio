import type { Server } from 'socket.io';
import { DatabaseError } from 'pg';
import * as cardsModel from './cards.model';
import { findDeviceById } from '../taptrace/devices.model';
import { isOnline } from '../taptrace/online';
import { findActiveTripByVehicle } from '../trips/trips.model';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors';
import { logger } from '../../shared/utils/logger';
import { ID_PATTERN } from '../taptrace/devices.types';
import { emitEnrolEnded, emitEnrolTap } from './cards.socket';
import {
    CONFIRM_TAPS,
    ENROL_MINUTES,
    type CardRow,
    type EnrolEndReason,
    type EnrolSessionView,
    type LinkCardDto,
} from './cards.types';

// ---------------------------------------------------------------- reading sessions

/**
 * Sessions whose time ran out get closed here, and their screens told. Called whenever a
 * session is looked at, and by the timer set when one starts (that timer is lost on a
 * restart; the page's own polling then finds the session closed).
 */
async function closeExpired(io: Server | undefined): Promise<void> {
    for (const id of await cardsModel.closeExpiredSessions()) {
        emitEnrolEnded(io, id, 'expired');
    }
}

const expiryTimers = new Map<string, NodeJS.Timeout>();

function scheduleExpiry(io: Server | undefined, sessionId: string, expiresAt: Date): void {
    clearTimeout(expiryTimers.get(sessionId));
    const wait = Math.max(0, expiresAt.getTime() - Date.now()) + 500; // just after, so it is past due
    const timer = setTimeout(() => {
        expiryTimers.delete(sessionId);
        closeExpired(io).catch((err: Error) =>
            logger.error('Could not close an expired enrolment session: %s', err.message)
        );
    }, wait);
    timer.unref(); // never keeps the process alive
    expiryTimers.set(sessionId, timer);
}

async function viewOf(sessionId: string): Promise<EnrolSessionView> {
    const session = ID_PATTERN.test(sessionId)
        ? await cardsModel.findSessionById(sessionId)
        : undefined;
    if (!session) throw new NotFoundError('Reading session not found');
    return { ...session, taps: await cardsModel.listTaps(sessionId), confirm_taps: CONFIRM_TAPS };
}

/** One session with each card seen and its tap count; the page reloads from here. */
export async function getSession(io: Server | undefined, sessionId: string) {
    await closeExpired(io);
    await closeIfTripRunning(io, sessionId);
    return viewOf(sessionId);
}

/**
 * A trip wins over card reading. Every trip start in the server ends the session
 * (endSessionsOfVehicle), but a trip opened outside it (`yarn trips start`) can't tell
 * us; the next read of the session closes it instead.
 */
async function closeIfTripRunning(io: Server | undefined, sessionId: string): Promise<void> {
    if (!ID_PATTERN.test(sessionId)) return;
    const session = await cardsModel.findSessionById(sessionId);
    if (!session || session.ended_at) return;
    const device = await findDeviceById(session.device_id);
    if (device?.vehicle_id && (await findActiveTripByVehicle(device.vehicle_id))) {
        await endSessionOfDevice(io, session.device_id, 'trip_started');
    }
}

/**
 * Starts reading cards on a unit. The unit must be registered and have no trip running
 * (a boarding belongs to a trip, so a tap during a trip is a boarding, never an enrolment).
 * Starting again on a unit that is already reading returns that session.
 */
export async function startSession(
    io: Server | undefined,
    deviceId: string,
    adminId: string
): Promise<EnrolSessionView> {
    const device = await findDeviceById(deviceId);
    if (!device) throw new NotFoundError('TapTrace unit not found');
    if (device.status !== 'registered') {
        throw new ConflictError('Only a registered TapTrace unit can read cards');
    }
    if (device.vehicle_id && (await findActiveTripByVehicle(device.vehicle_id))) {
        throw new ConflictError('A trip is running on this unit. End it before reading cards.');
    }
    // A unit that reports health and has gone quiet can't hear us: refuse. Firmware 11 sends
    // no health (health_at stays empty), so for it "registered, no trip" is all there is.
    if (device.health_at && !isOnline(device.last_seen)) {
        throw new ConflictError(
            'This TapTrace unit is offline, so it cannot read cards. Check its power and signal.'
        );
    }

    await closeExpired(io);
    let session = await cardsModel.findOpenSessionByDevice(deviceId);
    if (!session) {
        try {
            const id = await cardsModel.insertSession(deviceId, adminId, ENROL_MINUTES);
            session = (await cardsModel.findSessionById(id))!;
        } catch (err) {
            // Someone else started one in the same instant: use theirs.
            if (!(err instanceof DatabaseError && err.code === '23505')) throw err;
            session = await cardsModel.findOpenSessionByDevice(deviceId);
            if (!session) throw err;
        }
        scheduleExpiry(io, session.session_id, session.expires_at);
    }
    return viewOf(session.session_id);
}

export async function stopSession(io: Server | undefined, sessionId: string) {
    await closeExpired(io);
    const session = await viewOf(sessionId);
    if (await cardsModel.endSession(session.session_id)) {
        emitEnrolEnded(io, session.session_id, 'stopped');
    }
    return viewOf(sessionId);
}

/** Five more minutes, counted from now. */
export async function extendSession(io: Server | undefined, sessionId: string) {
    await closeExpired(io);
    const session = await viewOf(sessionId);
    if (!(await cardsModel.extendSession(session.session_id, ENROL_MINUTES))) {
        throw new ConflictError('This reading session is over. Start a new one.');
    }
    const fresh = await viewOf(sessionId);
    scheduleExpiry(io, sessionId, fresh.expires_at);
    return fresh;
}

/**
 * A trip has started on this vehicle (driver app, Simulator): a unit on it that is
 * reading cards stops, because during a trip every tap is a boarding.
 */
export async function endSessionsOfVehicle(io: Server | undefined, vehicleId: string): Promise<void> {
    for (const sessionId of await cardsModel.endOpenSessionsOfVehicle(vehicleId)) {
        emitEnrolEnded(io, sessionId, 'trip_started');
    }
}

/** Used by the bridge when a trip starts on a unit that is reading cards. */
export async function endSessionOfDevice(
    io: Server | undefined,
    deviceId: string,
    reason: EnrolEndReason
): Promise<void> {
    const sessionId = await cardsModel.endOpenSessionOfDevice(deviceId);
    if (sessionId) emitEnrolEnded(io, sessionId, reason);
}

/**
 * A card record from a unit. If the unit has a reading session open, the tap is counted
 * for that session and true is returned: it is NOT a boarding, and nothing is charged.
 * False means "not for enrolment", and the bridge carries on as usual.
 *
 *  - While a trip runs on the unit's vehicle, nothing counts: every tap (TAP or CARD) is a
 *    boarding. A trip wins over card reading (engineer's rule, 3 Dec 2026).
 *  - TAP is what firmware 11 sends for every card. It only counts when it was tapped after
 *    the session began, so taps that waited in the reader's queue are not mistaken for it.
 *  - CARD is what firmware 12 sends in its reading mode; otherwise it always counts.
 */
export async function recordEnrolTap(
    io: Server | undefined,
    unit: { device_id: string; device_code: string; vehicle_id: string | null },
    event: 'TAP' | 'CARD',
    uid: string,
    at: Date | undefined
): Promise<boolean> {
    const session = await cardsModel.findOpenSessionByDevice(unit.device_id);
    if (!session) return false;

    if (unit.vehicle_id && (await findActiveTripByVehicle(unit.vehicle_id))) return false;
    if (event === 'TAP') {
        const tapped = at?.getTime() ?? Date.now();
        // 30 s of slack for the difference between the reader's clock and ours.
        if (tapped < session.started_at.getTime() - 30_000) return false;
    }

    const count = await cardsModel.addTap(session.session_id, uid);
    const linkedTo = (await cardsModel.findActiveOwnerOfUid(uid)) ?? null;
    logger.info(
        `TapTrace ${unit.device_code}: card ${uid} read for enrolment (${count}/${CONFIRM_TAPS})`
    );
    emitEnrolTap(io, { session_id: session.session_id, uid, count, linked_to: linkedTo });
    return true;
}

// ---------------------------------------------------------------- cards

export function listCards(search?: string): Promise<CardRow[]> {
    return cardsModel.listActiveCards(search);
}

/**
 * Links the card to the account. The card must have been tapped CONFIRM_TAPS times in this
 * reading session (so a stray tap or a misread can't become a credential), and the
 * session must still be open. The card works at once: boarding looks cards up live.
 */
export async function linkCard(adminId: string, dto: LinkCardDto): Promise<CardRow> {
    const session = await cardsModel.findSessionById(dto.session_id);
    if (!session) throw new NotFoundError('Reading session not found');
    const open = await cardsModel.findOpenSessionByDevice(session.device_id);
    if (open?.session_id !== session.session_id) {
        throw new ConflictError('This reading session is over. Start a new one.');
    }

    const taps = await cardsModel.findTapCount(dto.session_id, dto.uid);
    if (taps < CONFIRM_TAPS) {
        throw new BadRequestError(
            `Tap this card ${CONFIRM_TAPS} separate times to confirm it (so far ${taps}).`
        );
    }
    if (!(await cardsModel.userExists(dto.user_id))) {
        throw new NotFoundError('Account not found');
    }

    // Checked here for a clear message; the unique indexes still decide a simultaneous pair.
    const owner = await cardsModel.findActiveOwnerOfUid(dto.uid);
    if (owner) throw new ConflictError(`This card is already linked to @${owner}. Unlink it first.`);

    try {
        const id = await cardsModel.insertCard(dto.uid, dto.user_id, adminId);
        return (await cardsModel.findCardById(id))!;
    } catch (err) {
        if (err instanceof DatabaseError && err.code === '23505') {
            throw new ConflictError(
                err.constraint === 'uq_nfc_credentials_active_uid'
                    ? 'This card was just linked to another account. Unlink it first.'
                    : 'That account already has an active card. Unlink it first.'
            );
        }
        throw err;
    }
}

export async function unlinkCard(adminId: string, credentialId: string): Promise<CardRow> {
    const card = ID_PATTERN.test(credentialId)
        ? await cardsModel.findCardById(credentialId)
        : undefined;
    if (!card) throw new NotFoundError('Card not found');
    if (!(await cardsModel.unlinkCard(credentialId, adminId))) {
        throw new ConflictError('This card is already unlinked');
    }
    return card;
}

import { createHash } from 'crypto';
import type { Server } from 'socket.io';
import { env } from '../../config/env.config';
import { logger } from '../../shared/utils/logger';
import { assertUuid } from '../../shared/utils/ids';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors';
import { emitToAdmins } from '../../shared/sockets/adminRoom';
import type { ActiveTripRow, PublicActiveTripRow } from '../tracking/tracking.types';
import * as model from './replays.model';
import type { ReplayPoint, ReplayState, ReplayView } from './replays.types';

/**
 * Trip replays (4 Dec 2026, engineer's decision).
 *
 * The super admin picks a finished REAL trip and it is played again on every live map,
 * exactly as it was recorded: same positions, same timing, gaps included, then again
 * from the start. The maps show it like a live trip; selecting it says "Recorded trip"
 * (the row carries `replay_of`).
 *
 * A replay writes nothing to trips or location_updates, so reports, analytics, the
 * vehicle's real trips and the bridge never see it. Where a replay is in its recording
 * is worked out from the clock ((now - started_at) modulo the trip's length), so a
 * restart picks every replay up at the right place with nothing to save.
 *
 * Visibility: env REPLAYS_PUBLIC (default true). false = only admins see replays.
 */

const TICK_MS = 1000;

interface Loaded {
    replay_id: string;
    source: model.SourceTrip;
    points: ReplayPoint[];
    started_at: number; // ms
    started_by_name: string | null;
    length_ms: number; // the recorded trip's start to end
    cycle: number; // the round announced on the maps (-1 = none yet)
    sent: number; // index of the last point sent in this round (-1 = none)
}

const replays = new Map<string, Loaded>(); // key: replay_id
let ticker: NodeJS.Timeout | undefined;
let io: Server | undefined;

// The maps' trip id for one round of a replay. Each round is a new "trip" on the maps,
// as the real vehicle's next trip would be. Shaped like a UUID because clients store
// trip ids as UUIDs; derived from the replay and the round so every client agrees.
function tripIdOf(replayId: string, cycle: number): string {
    const h = createHash('sha1').update(`${replayId}:${cycle}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

interface Position {
    cycle: number;
    cycleStart: number; // ms
    index: number; // last recorded point reached in this round, -1 = before the first
}

function positionAt(r: Loaded, now: number): Position {
    const elapsed = Math.max(0, now - r.started_at);
    const cycle = Math.floor(elapsed / r.length_ms);
    const into = elapsed - cycle * r.length_ms;
    let index = -1;
    // Points are in time order; a binary search keeps a long trip cheap every second.
    let lo = 0;
    let hi = r.points.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (r.points[mid].offset_ms <= into) {
            index = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return { cycle, cycleStart: r.started_at + cycle * r.length_ms, index };
}

/** A replay as one row of GET /tracking/active (the `trip:started` payload too). */
function rowOf(r: Loaded, now: number): ActiveTripRow {
    const p = positionAt(r, now);
    const point = p.index >= 0 ? r.points[p.index] : undefined;
    return {
        trip_id: tripIdOf(r.replay_id, p.cycle),
        status: 'active',
        start_time: new Date(p.cycleStart),
        plate_number: r.source.plate_number,
        vehicle_type: r.source.vehicle_type as ActiveTripRow['vehicle_type'],
        capacity: r.source.capacity,
        route_id: r.source.route_id,
        route_name: r.source.route_name,
        driver_name: r.source.driver_name,
        passenger_count: 0, // nobody can board a replay
        latitude: point?.lat ?? null,
        longitude: point?.lng ?? null,
        // When this position was "sent" in the replay, so the maps age it exactly as
        // they aged the real one (a long gap in the recording goes delayed, then offline).
        last_location_at: point ? new Date(p.cycleStart + point.offset_ms) : null,
        is_simulated: false,
        replay_of: new Date(r.source.start_time).toISOString(),
    };
}

function publicRowOf(r: Loaded, now: number): PublicActiveTripRow {
    const { driver_name, is_simulated, ...row } = rowOf(r, now);
    return row;
}

/** Replays as active-trip rows. `admin` = the caller is an admin (sees them even when not public). */
export function activeReplayRows(admin: boolean): ActiveTripRow[] {
    if (!env.REPLAYS_PUBLIC && !admin) return [];
    const now = Date.now();
    return [...replays.values()].map((r) => rowOf(r, now));
}

export function publicReplayRows(): PublicActiveTripRow[] {
    if (!env.REPLAYS_PUBLIC) return [];
    const now = Date.now();
    return [...replays.values()].map((r) => publicRowOf(r, now));
}

// Same events as a live trip, to everyone, or to admins only when replays aren't public.
function emit(event: string, payload: unknown): void {
    if (env.REPLAYS_PUBLIC) io?.emit(event, payload);
    else emitToAdmins(io, event, payload);
}

function tick(): void {
    const now = Date.now();
    for (const r of replays.values()) {
        const p = positionAt(r, now);
        if (p.cycle !== r.cycle) {
            // A new round: the last round's trip ends and a new one starts, like the
            // real vehicle finishing a trip and starting the next.
            if (r.cycle >= 0) emit('trip:ended', { trip_id: tripIdOf(r.replay_id, r.cycle) });
            r.cycle = p.cycle;
            r.sent = -1;
            emit('trip:started', rowOf(r, now));
        }
        if (p.index > r.sent) {
            // Normally one new point per tick. After a stall only the newest is sent:
            // the maps need where the vehicle is, not every point it passed.
            const point = r.points[p.index];
            const at = new Date(p.cycleStart + point.offset_ms);
            emit('location:update', {
                update_id: tripIdOf(r.replay_id, p.cycle * 100000 + p.index),
                trip_id: tripIdOf(r.replay_id, p.cycle),
                latitude: point.lat,
                longitude: point.lng,
                recorded_at: at,
            });
            r.sent = p.index;
        }
    }
}

async function load(row: model.ReplayRow): Promise<Loaded | undefined> {
    const source = await model.findReplayableTrip(row.source_trip_id);
    if (!source) return undefined;
    const points = await model.findTripPoints(row.source_trip_id);
    if (points.length < 2) return undefined;
    const length = Math.max(
        new Date(source.end_time).getTime() - new Date(source.start_time).getTime(),
        points[points.length - 1].offset_ms + TICK_MS
    );
    const r: Loaded = {
        replay_id: row.replay_id,
        source,
        points,
        started_at: new Date(row.started_at).getTime(),
        started_by_name: row.started_by_name,
        length_ms: length,
        cycle: -1,
        sent: -1,
    };
    // Already in the middle of a round (after a restart): the maps learn about it on
    // their next fetch; mark the round as announced so it isn't announced twice.
    const p = positionAt(r, Date.now());
    if (Date.now() - r.started_at > TICK_MS * 2) {
        r.cycle = p.cycle;
        r.sent = p.index;
    }
    return r;
}

/** At start-up: picks up every replay that was running. Never throws. */
export async function startReplays(server: Server | undefined): Promise<void> {
    io = server;
    try {
        for (const row of await model.findRunningReplays()) {
            const r = await load(row);
            if (r) replays.set(r.replay_id, r);
            else logger.warn(`Replay ${row.replay_id}: its trip can't be replayed any more - skipped`);
        }
        if (replays.size) logger.info(`Replays: ${replays.size} running`);
    } catch (err) {
        logger.error(`Replays not loaded: ${(err as Error).message}`);
    }
    ticker ??= setInterval(tick, TICK_MS);
}

export function stopReplays(): void {
    if (ticker) clearInterval(ticker);
    ticker = undefined;
}

function viewOf(r: Loaded, now: number): ReplayView {
    const p = positionAt(r, now);
    return {
        replay_id: r.replay_id,
        source_trip_id: r.source.trip_id,
        device_code: r.source.device_code,
        plate_number: r.source.plate_number,
        route_name: r.source.route_name,
        source_start: new Date(r.source.start_time).toISOString(),
        source_end: new Date(r.source.end_time).toISOString(),
        points: r.points.length,
        started_at: new Date(r.started_at).toISOString(),
        started_by_name: r.started_by_name,
        current_trip_id: tripIdOf(r.replay_id, p.cycle),
        progress: (now - p.cycleStart) / r.length_ms,
        loops_completed: p.cycle,
    };
}

export async function getReplayState(): Promise<ReplayState> {
    const now = Date.now();
    return {
        public: env.REPLAYS_PUBLIC,
        running: [...replays.values()].map((r) => viewOf(r, now)),
        recordable: await model.findRecordedTrips(),
    };
}

export async function startReplay(tripId: string, userId: string): Promise<ReplayView> {
    assertUuid(tripId, 'Trip');
    const source = await model.findReplayableTrip(tripId);
    if (!source) {
        throw new BadRequestError('Only a finished trip from a real TapTrace unit can be replayed');
    }
    const row = await model.insertReplay(tripId, userId);
    if (!row) throw new ConflictError('This trip is already being replayed');
    const r = await load(row);
    if (!r) {
        await model.endReplay(row.replay_id, userId);
        throw new BadRequestError('This trip has fewer than two recorded positions');
    }
    replays.set(r.replay_id, r);
    logger.info(`Replay ${r.replay_id}: started, trip ${tripId} (${r.points.length} points)`);
    tick(); // on the maps straight away
    return viewOf(r, Date.now());
}

export async function stopReplay(replayId: string, userId: string): Promise<void> {
    assertUuid(replayId, 'Replay');
    const ended = await model.endReplay(replayId, userId);
    const r = replays.get(replayId);
    replays.delete(replayId);
    if (r && r.cycle >= 0) emit('trip:ended', { trip_id: tripIdOf(replayId, r.cycle) });
    if (!ended && !r) throw new NotFoundError('No running replay with this id');
    logger.info(`Replay ${replayId}: stopped`);
}

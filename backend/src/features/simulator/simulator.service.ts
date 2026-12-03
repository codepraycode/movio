import type { Server } from 'socket.io';
import { query } from '../../config/db';
import { env } from '../../config/env.config';
import { logger } from '../../shared/utils/logger';
import { assertUuid } from '../../shared/utils/ids';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors';
import { handleTap, type TapOutcome } from '../boarding/tap.service';
import { findRouteById } from '../routes/routes.model';
import { findActiveTripRowById } from '../tracking/tracking.model';
import { recordLocationUpdate } from '../tracking/tracking.service';
import { emitLocationUpdate } from '../tracking/tracking.socket';
import { endTrip, findActiveTripByVehicle, findTripById, insertTrip } from '../trips/trips.model';
import { emitTripEnded, emitTripStarted } from '../trips/trips.socket';
import { findVehicleWithDriverById } from '../vehicles/vehicles.model';
import { findDeviceById } from '../taptrace/devices.model';
import { advance, measurePath, pointAt, type MeasuredPath } from './path';
import type { SimulationView, SimulatorState } from './simulator.types';

/**
 * Dashboard simulator (LOCAL TESTING ONLY, SIMULATOR_ENABLED=true).
 *
 * A simulated trip plays a TapTrace unit: the admin picks a registered unit, and the
 * trip is opened on its vehicle for that vehicle's assigned driver (same checks as the
 * MQTT bridge), a position is saved every 5 s along the route's road line (or
 * straight between its stops if no line is drawn), and taps go through the same rules
 * as the real reader (tap.service.ts) - so they charge real credits.
 *
 * The trip rows are flagged is_simulated: reports leave them out and the public
 * website map doesn't show them. The timers live in this process, so a restart
 * stops them; endOrphanedSimulations() closes what they left behind.
 */

const INTERVAL_MS = 5000; // the real reader's LOCATION schedule (firmware §6)
const DEFAULT_SPEED_KMH = 20;

interface Run {
    view: Omit<SimulationView, 'lat' | 'lng' | 'progress' | 'heading_to'>;
    path: MeasuredPath;
    at: number; // metres from the origin
    forward: boolean;
    timer: NodeJS.Timeout;
    busy: boolean; // a tick is still saving: skip the next one rather than pile up
}

const runs = new Map<string, Run>(); // key: trip_id

function viewOf(run: Run): SimulationView {
    const here = pointAt(run.path, run.at);
    return {
        ...run.view,
        lat: here.lat,
        lng: here.lng,
        progress: run.path.length === 0 ? 0 : run.at / run.path.length,
        heading_to: run.forward ? 'destination' : 'origin',
    };
}

export function getState(): SimulatorState {
    return {
        enabled: env.SIMULATOR_ENABLED,
        interval_seconds: INTERVAL_MS / 1000,
        runs: [...runs.values()].map(viewOf),
    };
}

export async function startSimulation(
    io: Server | undefined,
    deviceId: string,
    routeId: string | undefined,
    speedKmh = DEFAULT_SPEED_KMH
): Promise<SimulationView> {
    // The same checks the bridge makes before a reader's TRIP_START counts.
    const device = await findDeviceById(deviceId);
    if (!device) throw new NotFoundError('TapTrace unit not found');
    if (device.status !== 'registered') {
        throw new BadRequestError(`${device.device_code} is not registered (Fleet)`);
    }
    if (!device.vehicle_id) {
        throw new BadRequestError(`${device.device_code} is not assigned to a vehicle (Fleet)`);
    }
    const vehicleId = device.vehicle_id;
    if ([...runs.values()].some((r) => r.view.device_id === deviceId)) {
        throw new ConflictError(`${device.device_code} is already running a simulation`);
    }

    const vehicle = await findVehicleWithDriverById(vehicleId);
    if (!vehicle) throw new NotFoundError('Vehicle not found');
    if (!vehicle.is_active) throw new BadRequestError('This vehicle is deactivated');
    if (!vehicle.assigned_driver_id) {
        throw new BadRequestError(`${vehicle.plate_number} has no assigned driver (Fleet)`);
    }
    if (await findActiveTripByVehicle(vehicleId)) {
        throw new ConflictError(`${vehicle.plate_number} already has an active trip`);
    }

    const chosenRouteId = routeId ?? vehicle.default_route_id;
    if (!chosenRouteId) {
        throw new BadRequestError(`Pick a route: ${vehicle.plate_number} has no usual route`);
    }
    const route = await findRouteById(chosenRouteId);
    if (!route) throw new NotFoundError('Route not found');
    // The drawn road line if there is one, else straight lines between the stops.
    const points = route.path ?? route.stops.map(({ lat, lng }) => ({ lat, lng }));
    if (points.length < 2) {
        throw new BadRequestError('This route needs at least two points to drive along');
    }

    const trip = await insertTrip(
        vehicle.assigned_driver_id,
        vehicleId,
        route.route_id,
        device.device_id, // the trip shows this unit, like a reader's trip
        true // is_simulated
    );
    const row = await findActiveTripRowById(trip.trip_id);
    if (row) emitTripStarted(io, row);

    const run: Run = {
        view: {
            trip_id: trip.trip_id,
            device_id: device.device_id,
            device_code: device.device_code,
            vehicle_id: vehicleId,
            plate_number: vehicle.plate_number,
            route_id: route.route_id,
            route_name: route.route_name,
            speed_kmh: speedKmh,
            started_at: new Date(trip.start_time).toISOString(),
        },
        path: measurePath(points),
        at: 0,
        forward: true,
        busy: false,
        timer: setInterval(() => void tick(io, trip.trip_id), INTERVAL_MS),
    };
    runs.set(trip.trip_id, run);
    // last_seen is NOT touched: it must keep meaning "the real unit was heard from".
    logger.info(
        `Simulator: ${device.device_code} started trip ${trip.trip_id} on ${vehicle.plate_number} (${route.route_name}, ${speedKmh} km/h)`
    );

    await savePosition(io, run); // the first position straight away, at the origin
    return viewOf(run);
}

async function savePosition(io: Server | undefined, run: Run): Promise<void> {
    const here = pointAt(run.path, run.at);
    const update = await recordLocationUpdate(run.view.trip_id, here.lat, here.lng);
    emitLocationUpdate(io, update);
}

async function tick(io: Server | undefined, tripId: string): Promise<void> {
    const run = runs.get(tripId);
    if (!run || run.busy) return;
    run.busy = true;
    try {
        // Ended somewhere else (Control Room, `yarn trips end`): stop driving.
        const trip = await findTripById(tripId);
        if (!trip || trip.status !== 'active') {
            stopRun(tripId);
            logger.info(`Simulator: trip ${tripId} was ended elsewhere - stopped`);
            return;
        }
        const step = (run.view.speed_kmh / 3.6) * (INTERVAL_MS / 1000);
        Object.assign(run, advance(run.path.length, run.at, run.forward, step));
        await savePosition(io, run);
    } catch (err) {
        // A database blip skips one position; the next tick tries again.
        logger.error(`Simulator: trip ${tripId} tick failed: ${(err as Error).message}`);
    } finally {
        run.busy = false;
    }
}

function stopRun(tripId: string): void {
    const run = runs.get(tripId);
    if (run) clearInterval(run.timer);
    runs.delete(tripId);
}

function runningOrThrow(tripId: string): Run {
    assertUuid(tripId, 'Simulation');
    const run = runs.get(tripId);
    if (!run) throw new NotFoundError('No simulation is running for this trip');
    return run;
}

/** A card tapped on the simulated bus, where it is now. Same rules as the real reader. */
export async function simulateTap(
    io: Server | undefined,
    tripId: string,
    uid: string
): Promise<TapOutcome> {
    const run = runningOrThrow(tripId);
    const here = pointAt(run.path, run.at);
    // Stored the way the reader sends it: uppercase hex, no separators.
    const outcome = await handleTap(io, tripId, uid.toUpperCase(), here.lat, here.lng);
    logger.info(`Simulator: tap ${uid.toUpperCase()} on trip ${tripId} -> ${JSON.stringify(outcome)}`);
    return outcome;
}

export async function endSimulation(io: Server | undefined, tripId: string): Promise<void> {
    runningOrThrow(tripId);
    stopRun(tripId);
    const trip = await findTripById(tripId);
    if (trip?.status === 'active') {
        await endTrip(tripId);
        emitTripEnded(io, tripId);
    }
    logger.info(`Simulator: trip ${tripId} ended`);
}

/** Stops every timer (graceful shutdown). The trips stay active until the next start. */
export function stopAllSimulations(): void {
    for (const tripId of [...runs.keys()]) stopRun(tripId);
}

/**
 * At start-up: simulated trips still marked active lost their timers when the last
 * process stopped. End them so no frozen vehicle sits on the map.
 * Runs only with the simulator on, so the deployed backend never touches them.
 */
export async function endOrphanedSimulations(): Promise<number> {
    const result = await query<{ trip_id: string }>(
        `SELECT trip_id FROM trips WHERE status = 'active' AND is_simulated`
    );
    for (const { trip_id } of result.rows) {
        await endTrip(trip_id);
    }
    return result.rows.length;
}

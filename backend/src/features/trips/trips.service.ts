import { DatabaseError } from 'pg';
import * as tripsModel from './trips.model';
import { findComplaints } from '../complaints/complaints.model';
import { findTripFacts } from '../reports/trip-facts.model';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors';
import { assertUuid } from '../../shared/utils/ids';
import type { Trip } from '../../types';
import type { TripDetail, TripMonitorRow } from './trips.types';

export async function startTrip(
    driverId: string,
    vehicleId: string,
    routeId?: string,
    deviceId?: string
): Promise<Trip> {
    const activeTrip = await tripsModel.findActiveTripByVehicle(vehicleId);
    if (activeTrip) {
        throw new ConflictError('This vehicle already has an active trip');
    }

    try {
        return await tripsModel.insertTrip(driverId, vehicleId, routeId ?? null, deviceId ?? null);
    } catch (err) {
        if (err instanceof DatabaseError && err.code === '23503') {
            // foreign_key_violation
            throw new BadRequestError('vehicle_id, route_id, or device_id does not reference an existing record');
        }
        throw err;
    }
}

export async function endTrip(tripId: string, driverId: string): Promise<Trip> {
    const trip = await tripsModel.findTripById(tripId);
    if (!trip) {
        throw new NotFoundError('Trip not found');
    }
    if (trip.driver_id !== driverId) {
        throw new ForbiddenError('You can only end a trip you started');
    }
    if (trip.status !== 'active') {
        throw new ConflictError('Trip is not active');
    }

    return tripsModel.endTrip(tripId);
}

export async function listTrips(): Promise<TripMonitorRow[]> {
    return tripsModel.listTripsWithPassengerCounts();
}

export async function getTripDetail(tripId: string): Promise<TripDetail> {
    assertUuid(tripId, 'Trip');
    const [facts] = await findTripFacts(new Date(0), tripId);
    const detail = await tripsModel.findTripDetail(tripId);
    if (!facts || !detail) {
        throw new NotFoundError('Trip not found');
    }
    const [passengers, path, complaints] = await Promise.all([
        tripsModel.findTripPassengers(tripId),
        tripsModel.findTripPath(tripId),
        findComplaints({ tripId }),
    ]);
    return { ...facts, ...detail, passengers, path, complaints };
}

export async function setTripRoute(tripId: string, routeId: string | null): Promise<TripDetail> {
    assertUuid(tripId, 'Trip');
    try {
        if (!(await tripsModel.setTripRoute(tripId, routeId))) {
            throw new NotFoundError('Trip not found');
        }
    } catch (err) {
        if (err instanceof DatabaseError && err.code === '23503') {
            throw new BadRequestError('route_id does not reference an existing route');
        }
        throw err;
    }
    return getTripDetail(tripId);
}

/**
 * An admin closes a trip that was left running. The reader isn't told: it still
 * thinks its trip is on until the driver presses the button.
 */
export async function endTripAsAdmin(tripId: string): Promise<Trip> {
    assertUuid(tripId, 'Trip');
    const trip = await tripsModel.findTripById(tripId);
    if (!trip) {
        throw new NotFoundError('Trip not found');
    }
    if (trip.status !== 'active') {
        throw new ConflictError('Trip is not active');
    }
    return tripsModel.endTrip(tripId);
}

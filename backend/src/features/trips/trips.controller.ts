import type { Request, Response, NextFunction } from 'express';
import * as tripsService from './trips.service';
import { emitTripStarted, emitTripEnded } from './trips.socket';
import { findActiveTripRowById } from '../tracking/tracking.model';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import type { SetTripRouteDto, TripStartDto } from './trips.types';
import { endSessionsOfVehicle } from '../cards/cards.service';

/**
 * POST /api/v1/trips/start
 * req.body is a validated TripStartDto - see trips.routes.ts's
 * validateDto(TripStartDto) middleware. Driver JWT required.
 */
export async function startTrip(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { vehicle_id, route_id, device_id } = req.body as TripStartDto;

    try {
        const trip = await tripsService.startTrip(req.user!.user_id, vehicle_id, route_id, device_id);

        // Broadcast the new trip in the same shape GET /tracking/active returns,
        // so live map clients can show it without waiting for their next poll.
        const row = await findActiveTripRowById(trip.trip_id);
        if (row) emitTripStarted(req.app.get('io'), row);
        // During a trip every tap is a boarding: a unit on this vehicle stops reading cards.
        await endSessionsOfVehicle(req.app.get('io'), vehicle_id);

        sendSuccess(res, trip, 'Trip started', 201);
    } catch (err) {
        next(err);
    }
}

/**
 * POST /api/v1/trips/:id/end
 * Driver JWT required - only the driver who started the trip can end it.
 */
export async function endTrip(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const trip = await tripsService.endTrip(req.params.id, req.user!.user_id);
        emitTripEnded(req.app.get('io'), trip.trip_id);
        sendSuccess(res, trip, 'Trip ended');
    } catch (err) {
        next(err);
    }
}

/**
 * GET /api/v1/admin/trips
 * Admin JWT required. Active + recently completed trips with passenger counts.
 */
export async function listTrips(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const trips = await tripsService.listTrips();
        sendSuccess(res, trips, 'Trips retrieved');
    } catch (err) {
        next(err);
    }
}

/** GET /api/v1/admin/trips/:id */
export async function getTrip(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await tripsService.getTripDetail(req.params.id), 'Trip retrieved');
    } catch (err) {
        next(err);
    }
}

/** PATCH /api/v1/admin/trips/:id */
export async function setTripRoute(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { route_id } = req.body as SetTripRouteDto;

    try {
        const trip = await tripsService.setTripRoute(req.params.id, route_id);
        sendSuccess(res, trip, 'Route set');
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/trips/:id/end */
export async function endTripAsAdmin(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const trip = await tripsService.endTripAsAdmin(req.params.id);
        emitTripEnded(req.app.get('io'), trip.trip_id);
        sendSuccess(res, trip, 'Trip ended');
    } catch (err) {
        next(err);
    }
}

import type { Request, Response, NextFunction } from 'express';
import { authenticateBoarding as runBoardingAuth } from './boarding.service';
import { countOnboard, findTripHistoryByStudent } from './boarding.model';
import { emitPassengerUpdate } from './boarding.socket';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import type { BoardingDto } from './boarding.types';

/**
 * GET /api/v1/boarding/my-trips
 * The authenticated user's own boarding history (MOB-7 "My trips") —
 * requireAuth applied in boarding.routes.ts.
 */
export async function getMyTrips(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const trips = await findTripHistoryByStudent(req.user!.user_id);
        sendSuccess(res, trips, 'Trip history retrieved');
    } catch (err) {
        next(err);
    }
}

/**
 * POST /api/v1/boarding/authenticate
 * req.body is a validated BoardingDto by the time it gets here - see
 * boarding.routes.ts's validateDto(BoardingDto) middleware.
 *
 * NOT behind a student JWT: the student isn't logged into anything at the point of
 * boarding, the reader is the caller. It is behind requireDeviceKey (x-device-key
 * header). TODO: that is one shared key, not one per TapTrace unit. The real reader
 * uses MQTT instead; only the deprecated simulators call this.
 */
export async function authenticateBoarding(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    const { uid, trip_id, latitude, longitude } = req.body as BoardingDto;

    try {
        const result = await runBoardingAuth(uid, trip_id, latitude, longitude);

        // A new boarding changes the trip's live occupancy - push the fresh count to
        // connected clients (mobile map info sheet, dashboard). A repeat tap changes nothing.
        if (result.success && result.action === 'tap_in') {
            const passengerCount = await countOnboard(trip_id);
            emitPassengerUpdate(req.app.get('io'), {
                trip_id,
                passenger_count: passengerCount,
                action: result.action,
            });
        }

        // The caller is a device, not the student: it doesn't need the account id.
        const { user_id: _userId, ...forDevice } = result;
        sendSuccess(res, forDevice, 'Boarding attempt processed');
    } catch (err) {
        next(err);
    }
}

import * as trackingModel from './tracking.model';
import { activeReplayRows, publicReplayRows } from '../replays/replays.service';
import type { LocationUpdateRow, ActiveTripRow, PublicActiveTripRow } from './tracking.types';

export async function recordLocationUpdate(
    tripId: string,
    latitude: number,
    longitude: number,
    at?: Date
): Promise<LocationUpdateRow> {
    return trackingModel.insertLocationUpdate(tripId, latitude, longitude, at);
}

/** What the student app map and admin dashboard both poll/subscribe to. */
// Live trips first, then any replays of recorded trips (features/replays).
// `admin` = the caller's token says admin: admins see replays even when they aren't public.
export async function getActiveTripsWithLocation(admin = false): Promise<ActiveTripRow[]> {
    const live = await trackingModel.findActiveTripsWithLastLocation();
    return [...live, ...activeReplayRows(admin)];
}

/** Public, driver-anonymised active trips for the unauthenticated website live map. */
export async function getPublicActiveTrips(): Promise<PublicActiveTripRow[]> {
    const live = await trackingModel.findPublicActiveTrips();
    return [...live, ...publicReplayRows()];
}

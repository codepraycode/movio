import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/auth.middleware';
import {
    updateLocation,
    getActiveTrips,
    getPublicActiveTripsController,
} from './tracking.controller';
import { requireDeviceKey } from '../../shared/middlewares/deviceKey.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { LocationUpdateDto } from './tracking.types';

const router = Router();

// Called by a device, not a person: needs the x-device-key header. Only the deprecated
// simulators use it (the real reader uses MQTT, features/taptrace/bridge.ts).
// TODO: one shared key, not one per unit; remove the route when the simulators go.
router.post('/update', requireDeviceKey, validateDto(LocationUpdateDto), updateLocation);
router.get('/public/active', getPublicActiveTripsController); // called by the public website live map (no auth, driver-anonymised)
router.get('/active', requireAuth, getActiveTrips); // called by student app / dashboard

export default router;

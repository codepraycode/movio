import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/auth.middleware';
import {
    updateLocation,
    getActiveTrips,
    getPublicActiveTripsController,
} from './tracking.controller';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { LocationUpdateDto } from './tracking.types';

const router = Router();

// TODO: open to anyone, and only the deprecated simulators call it (the real reader
// uses MQTT). Close or remove it once the bridge handles locations.
router.post('/update', validateDto(LocationUpdateDto), updateLocation);
router.get('/public/active', getPublicActiveTripsController); // called by the public website live map (no auth, driver-anonymised)
router.get('/active', requireAuth, getActiveTrips); // called by student app / dashboard

export default router;

import { Router } from 'express';
import { authenticateBoarding, getMyTrips } from './boarding.controller';
import { requireAuth } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { requireDeviceKey } from '../../shared/middlewares/deviceKey.middleware';
import { BoardingDto } from './boarding.types';

const router = Router();

// Called by a device, not a person: needs the x-device-key header (see boarding.controller.ts)
router.post('/authenticate', requireDeviceKey, validateDto(BoardingDto), authenticateBoarding);

// A user's own boarding/trip history (mobile "My trips" screen).
router.get('/my-trips', requireAuth, getMyTrips);

export default router;

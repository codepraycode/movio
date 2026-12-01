import { Router } from 'express';
import { authenticateBoarding, getMyTrips } from './boarding.controller';
import { requireAuth } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { BoardingDto } from './boarding.types';

const router = Router();

// See boarding.controller.ts for the note on device-level auth being a TODO
router.post('/authenticate', validateDto(BoardingDto), authenticateBoarding);

// A user's own boarding/trip history (mobile "My trips" screen).
router.get('/my-trips', requireAuth, getMyTrips);

export default router;

import { Router, type RequestHandler } from 'express';
import { env } from '../../config/env.config';
import { requireAdmin, requireAuth } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { NotFoundError } from '../../shared/errors';
import { end, getState, start, tap } from './simulator.controller';
import { SimulatedTapDto, StartSimulationDto } from './simulator.types';

// With SIMULATOR_ENABLED off (always, on Render) these routes don't exist.
const requireSimulatorOn: RequestHandler = (_req, _res, next) => {
    next(env.SIMULATOR_ENABLED ? undefined : new NotFoundError('The simulator is off on this server'));
};

// Mounted at /api/v1/admin/simulator in app.ts. GET answers even when off, so the
// dashboard knows whether to show the Simulator page.
export const adminSimulatorRouter = Router();
adminSimulatorRouter.get('/', requireAuth, requireAdmin, getState);
adminSimulatorRouter.post(
    '/trips',
    requireAuth,
    requireAdmin,
    requireSimulatorOn,
    validateDto(StartSimulationDto),
    start
);
adminSimulatorRouter.post(
    '/trips/:id/tap',
    requireAuth,
    requireAdmin,
    requireSimulatorOn,
    validateDto(SimulatedTapDto),
    tap
);
adminSimulatorRouter.post('/trips/:id/end', requireAuth, requireAdmin, requireSimulatorOn, end);

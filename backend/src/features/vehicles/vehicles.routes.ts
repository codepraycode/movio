import { Router } from 'express';
import { listVehicles, assignDriver, createVehicle, updateVehicle } from './vehicles.controller';
import { requireAuth, requireAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { AssignDriverDto, CreateVehicleDto, UpdateVehicleDto } from './vehicles.types';

// Admin-only, mounted at /api/v1/admin/vehicles in app.ts
export const adminVehiclesRouter = Router();
adminVehiclesRouter.get('/', requireAuth, requireAdmin, listVehicles);
adminVehiclesRouter.post('/', requireAuth, requireAdmin, validateDto(CreateVehicleDto), createVehicle);
adminVehiclesRouter.patch('/:id', requireAuth, requireAdmin, validateDto(UpdateVehicleDto), updateVehicle);
adminVehiclesRouter.patch(
    '/:id/assign-driver',
    requireAuth,
    requireAdmin,
    validateDto(AssignDriverDto),
    assignDriver
);

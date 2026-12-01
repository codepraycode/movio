import { Router } from 'express';
import {
    listDevices,
    registerDevice,
    updateDevice,
    removeDevice,
    acceptHardware,
} from './devices.controller';
import { requireAuth, requireAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { DeviceDetailsDto } from './devices.types';

// Admin-only, mounted at /api/v1/admin/devices in app.ts. There is no POST /:
// units add themselves by reaching the backend (taptrace.bridge.ts).
export const adminDevicesRouter = Router();
adminDevicesRouter.get('/', requireAuth, requireAdmin, listDevices);
adminDevicesRouter.post(
    '/:id/register',
    requireAuth,
    requireAdmin,
    validateDto(DeviceDetailsDto),
    registerDevice
);
adminDevicesRouter.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateDto(DeviceDetailsDto),
    updateDevice
);
adminDevicesRouter.delete('/:id', requireAuth, requireAdmin, removeDevice);
adminDevicesRouter.post('/:id/accept-hardware', requireAuth, requireAdmin, acceptHardware);

import { Router } from 'express';
import { listDevices, registerDevice, updateDevice, acceptHardware } from './devices.controller';
import { requireAuth, requireAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { RegisterDeviceDto, UpdateDeviceDto } from './devices.types';

// Admin-only, mounted at /api/v1/admin/devices in app.ts
export const adminDevicesRouter = Router();
adminDevicesRouter.get('/', requireAuth, requireAdmin, listDevices);
adminDevicesRouter.post(
    '/',
    requireAuth,
    requireAdmin,
    validateDto(RegisterDeviceDto),
    registerDevice
);
adminDevicesRouter.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateDto(UpdateDeviceDto),
    updateDevice
);
adminDevicesRouter.post('/:id/accept-hardware', requireAuth, requireAdmin, acceptHardware);

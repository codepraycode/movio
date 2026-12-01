import { Router } from 'express';
import { listDevices, registerDevice, updateDevice, acceptHardware } from './devices.controller';
import { requireAuth, requireRole } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { RegisterDeviceDto, UpdateDeviceDto } from './devices.types';

// Admin-only, mounted at /api/v1/admin/devices in app.ts
export const adminDevicesRouter = Router();
adminDevicesRouter.get('/', requireAuth, requireRole('admin'), listDevices);
adminDevicesRouter.post(
    '/',
    requireAuth,
    requireRole('admin'),
    validateDto(RegisterDeviceDto),
    registerDevice
);
adminDevicesRouter.patch(
    '/:id',
    requireAuth,
    requireRole('admin'),
    validateDto(UpdateDeviceDto),
    updateDevice
);
adminDevicesRouter.post('/:id/accept-hardware', requireAuth, requireRole('admin'), acceptHardware);

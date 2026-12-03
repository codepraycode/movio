import { Router } from 'express';
import {
    listDevices,
    listFleet,
    registerDevice,
    updateDevice,
    removeDevice,
    acceptHardware,
    createCommand,
    listCommands,
    listDiag,
} from './devices.controller';
import { requireAuth, requireAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { DeviceDetailsDto } from './devices.types';
import { CommandDto } from './commands.types';

// Admin-only, mounted at /api/v1/admin/devices in app.ts. There is no POST /:
// units add themselves by reaching the backend (bridge.ts).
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
adminDevicesRouter.post(
    '/:id/commands',
    requireAuth,
    requireAdmin,
    validateDto(CommandDto),
    createCommand
);
adminDevicesRouter.get('/:id/commands', requireAuth, requireAdmin, listCommands);
adminDevicesRouter.get('/:id/diag', requireAuth, requireAdmin, listDiag);

// Mounted at /api/v1/admin/fleet: units that are on a trip or ready (B8).
export const adminFleetRouter = Router();
adminFleetRouter.get('/', requireAuth, requireAdmin, listFleet);

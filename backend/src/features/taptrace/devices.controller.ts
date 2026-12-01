import type { Request, Response, NextFunction } from 'express';
import * as devicesService from './devices.service';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import type { RegisterDeviceDto, UpdateDeviceDto } from './devices.types';

/**
 * GET /api/v1/admin/devices
 * Admin JWT required.
 */
export async function listDevices(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const devices = await devicesService.listDevices();
        sendSuccess(res, devices, 'TapTrace units retrieved');
    } catch (err) {
        next(err);
    }
}

/**
 * POST /api/v1/admin/devices
 * Admin JWT required. The unit's broker token is created separately in the flespi panel.
 */
export async function registerDevice(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    const { device_code, vehicle_id, sim_number } = req.body as RegisterDeviceDto;

    try {
        const device = await devicesService.registerDevice(
            device_code,
            vehicle_id ?? null,
            sim_number?.trim() || null
        );
        sendSuccess(res, device, 'TapTrace unit registered', 201);
    } catch (err) {
        next(err);
    }
}

/**
 * PATCH /api/v1/admin/devices/:id
 * Admin JWT required. Also how a unit is deactivated - PATCH { is_active: false }, not deleted.
 */
export async function updateDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { vehicle_id, sim_number, is_active } = req.body as UpdateDeviceDto;

    try {
        const device = await devicesService.updateDevice(req.params.id, {
            vehicle_id,
            // "" from an emptied form field means "no number"; undefined means "unchanged"
            sim_number: sim_number === undefined ? undefined : sim_number?.trim() || null,
            is_active,
        });
        sendSuccess(res, device, 'TapTrace unit updated');
    } catch (err) {
        next(err);
    }
}

/**
 * POST /api/v1/admin/devices/:id/accept-hardware
 * Admin JWT required. Confirms that a reported board/modem/SIM change is genuine.
 */
export async function acceptHardware(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const device = await devicesService.acceptHardware(req.params.id);
        sendSuccess(res, device, 'New hardware accepted');
    } catch (err) {
        next(err);
    }
}

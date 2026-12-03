import type { Request, Response, NextFunction } from 'express';
import type { Server } from 'socket.io';
import * as devicesService from './devices.service';
import * as commandsService from './commands.service';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import { publishConfig } from './bridge';
import type { DeviceDetailsDto } from './devices.types';
import type { CommandDto } from './commands.types';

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
 * GET /api/v1/admin/fleet
 * Admin JWT required. The Control Room's "Vehicles" list: TapTrace units that are
 * on a trip or ready for one.
 */
export async function listFleet(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await devicesService.listFleet(), 'Fleet retrieved');
    } catch (err) {
        next(err);
    }
}

/** The form's fields, tidied: "" from an emptied box means "no number". */
function toPatch({ vehicle_id, sim_number }: DeviceDetailsDto) {
    return {
        vehicle_id,
        // undefined means "unchanged"
        sim_number: sim_number === undefined ? undefined : sim_number?.trim() || null,
    };
}

/**
 * POST /api/v1/admin/devices/:id/register
 * Admin JWT required. Lets a waiting (or previously removed) unit into the system.
 */
export async function registerDevice(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const patch = toPatch(req.body as DeviceDetailsDto);
        const device = await devicesService.registerDevice(req.params.id, patch);
        await publishConfig(device.device_code);
        sendSuccess(res, device, 'TapTrace unit registered');
    } catch (err) {
        next(err);
    }
}

/**
 * PATCH /api/v1/admin/devices/:id
 * Admin JWT required. Moves a registered unit to another vehicle, or changes its SIM number.
 */
export async function updateDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const patch = toPatch(req.body as DeviceDetailsDto);
        const device = await devicesService.updateDevice(req.params.id, patch);
        await publishConfig(device.device_code); // it may have moved to another vehicle
        sendSuccess(res, device, 'TapTrace unit updated');
    } catch (err) {
        next(err);
    }
}

/**
 * DELETE /api/v1/admin/devices/:id
 * Admin JWT required. Shuts the unit out. The row is kept for trip history.
 *
 * TODO: this doesn't touch the broker. To stop the unit connecting at all, its
 * flespi token has to be deleted by hand in the flespi panel.
 */
export async function removeDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const device = await devicesService.removeDevice(req.params.id);
        await publishConfig(device.device_code);
        sendSuccess(res, device, 'TapTrace unit removed');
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

const ioOf = (req: Request) => req.app.get('io') as Server | undefined;

/** POST /api/v1/admin/devices/:id/commands  {command, args?} - send a remote check. */
export async function createCommand(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const row = await commandsService.requestCommand(
            ioOf(req),
            req.params.id,
            req.body as CommandDto,
            req.user!.user_id
        );
        sendSuccess(res, row, 'Command sent', 201);
    } catch (err) {
        next(err);
    }
}

/** GET /api/v1/admin/devices/:id/commands - the unit's recent commands, newest first. */
export async function listCommands(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await commandsService.listCommands(ioOf(req), req.params.id), 'Commands retrieved');
    } catch (err) {
        next(err);
    }
}

/** GET /api/v1/admin/devices/:id/diag?since=<diag_id> - the unit's console lines. */
export async function listDiag(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const raw = typeof req.query.since === 'string' ? Number(req.query.since) : NaN;
        const since = Number.isInteger(raw) && raw >= 0 ? raw : null;
        sendSuccess(res, await commandsService.listDiag(req.params.id, since), 'Lines retrieved');
    } catch (err) {
        next(err);
    }
}

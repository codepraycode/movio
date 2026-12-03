import type { Server } from 'socket.io';
import { DatabaseError } from 'pg';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors';
import { logger } from '../../shared/utils/logger';
import { findActiveTripByVehicle } from '../trips/trips.model';
import { publishCommand } from './bridge';
import * as model from './commands.model';
import { findDeviceByCode, findDeviceById, touchLastSeen } from './devices.model';
import { emitDeviceCommand, emitDeviceDiag } from './devices.socket';
import { ID_PATTERN } from './devices.types';
import { isOnline } from './online';
import {
    DIAGNOSTICS,
    TIMED,
    commandText,
    parseDiagLine,
    type CommandDto,
    type CommandRow,
    type DiagRow,
} from './commands.types';

// ---------------------------------------------------------------- expiry

/** Closes commands that got no answer in time, and tells the dashboards. */
export async function expireStale(io: Server | undefined): Promise<void> {
    for (const row of await model.expireStaleCommands()) {
        logger.warn(`TapTrace ${row.device_code}: command ${row.command_id} (${row.command}) expired`);
        emitDeviceCommand(io, row);
    }
}

/** Runs expireStale() every 15 s (and whenever commands are read or sent). Never keeps the process alive. */
export function startCommandExpiry(io: Server): void {
    const timer = setInterval(() => {
        expireStale(io).catch((err: Error) =>
            logger.error('Could not expire device commands: %s', err.message)
        );
    }, 15_000);
    timer.unref();
}

// ---------------------------------------------------------------- admin requests

async function registeredDevice(deviceId: string) {
    const device = ID_PATTERN.test(deviceId) ? await findDeviceById(deviceId) : undefined;
    if (!device) throw new NotFoundError('TapTrace unit not found');
    return device;
}

/**
 * Sends one remote check to a unit. Refused (never queued) unless the unit is registered and
 * online: a command that waited for an offline unit would run at some surprising later time.
 * Maintenance modes (gps / nfc / test / retune) also need no trip running, and only one at a time.
 */
export async function requestCommand(
    io: Server | undefined,
    deviceId: string,
    dto: CommandDto,
    adminId: string
): Promise<CommandRow> {
    const device = await registeredDevice(deviceId);
    if (device.status !== 'registered') {
        throw new ConflictError('Only a registered TapTrace unit can be sent a command');
    }
    const { command } = dto;
    const args = dto.args ?? null;
    if (args !== null && !TIMED.includes(command)) {
        throw new BadRequestError(`"${command}" takes no minutes`);
    }
    if (!isOnline(device.last_seen)) {
        throw new ConflictError(
            "This TapTrace unit is offline. Commands can't reach it, and they are not saved for later."
        );
    }
    const diagnostic = DIAGNOSTICS.includes(command);
    if (diagnostic && device.vehicle_id && (await findActiveTripByVehicle(device.vehicle_id))) {
        throw new ConflictError('A trip is running on this unit. Checks can only run between trips.');
    }
    await expireStale(io); // a check nobody answered must not block this one

    let row: CommandRow;
    try {
        row = await model.insertCommand(device.device_id, command, args, adminId);
    } catch (err) {
        if (err instanceof DatabaseError && err.code === '23505') {
            throw new ConflictError('A check is already running on this unit. Stop it first.');
        }
        throw err;
    }

    try {
        await publishCommand(device.device_code, commandText(row));
    } catch (err) {
        const failed = await model.moveCommand(row.command_id, ['sent'], 'failed');
        if (failed) emitDeviceCommand(io, { ...failed, device_code: device.device_code });
        logger.error(`TapTrace ${device.device_code}: command not sent: ${(err as Error).message}`);
        throw new ConflictError('The command could not be sent: the broker is not reachable.');
    }
    emitDeviceCommand(io, { ...row, device_code: device.device_code });
    return row;
}

export async function listCommands(
    io: Server | undefined,
    deviceId: string,
    limit = 20
): Promise<CommandRow[]> {
    const device = await registeredDevice(deviceId);
    await expireStale(io); // anything overdue is closed (and screens told) before it is listed
    return model.listCommands(device.device_id, Math.min(Math.max(limit, 1), 50));
}

/** Console lines: newer than `since` (a diag_id) or, with no `since`, the latest ones. */
export async function listDiag(
    deviceId: string,
    since: number | null,
    limit = 200
): Promise<DiagRow[]> {
    const device = await registeredDevice(deviceId);
    return model.listDiagLines(device.device_id, since, Math.min(Math.max(limit, 1), 500));
}

// ---------------------------------------------------------------- from the unit

/**
 * A line from a unit's .../diag topic (called by the bridge). "<id> ok" / "<id> done" /
 * "<id> err why" move that command's status; other lines go to the console. Lines from a unit
 * that isn't registered are ignored: only registered units are ever sent anything.
 */
export async function recordDiag(io: Server, deviceCode: string, text: string): Promise<void> {
    const device = await findDeviceByCode(deviceCode);
    if (!device || device.status !== 'registered') {
        logger.warn(`TapTrace ${deviceCode}: diag line from a unit that is not registered - ignored`);
        return;
    }
    const message = parseDiagLine(text);
    if (!message) {
        logger.warn(`TapTrace ${deviceCode}: unreadable diag line "${text.slice(0, 80)}"`);
        return;
    }
    await touchLastSeen(device.device_id);

    // Only a command that belongs to this unit counts; an id that doesn't (or an old one) is
    // kept as an unsolicited line, with its text intact.
    const command = message.commandId === null ? undefined : await model.findCommand(message.commandId);
    const own = command && command.device_id === device.device_id ? command : undefined;
    const withCode = <T extends object>(row: T) => ({ ...row, device_code: deviceCode });

    if (own && message.control) {
        const { control } = message;
        let moved: CommandRow | undefined;
        if (control.kind === 'ok') {
            // A restart never says "done": the unit is gone. Its "ok" is the end.
            moved =
                own.command === 'restart'
                    ? await model.moveCommand(own.command_id, ['sent', 'running'], 'done')
                    : await model.moveCommand(own.command_id, ['sent'], 'running');
        } else if (control.kind === 'done') {
            moved = await model.moveCommand(own.command_id, ['sent', 'running'], 'done');
        } else {
            moved = await model.moveCommand(own.command_id, ['sent', 'running'], 'failed');
            const why = control.why ? `${own.command} failed: ${control.why}` : `${own.command} failed`;
            const line = await model.insertDiagLine(device.device_id, own.command_id, why);
            emitDeviceDiag(io, withCode(line));
        }
        if (moved) {
            emitDeviceCommand(io, withCode(moved));
            // "stop" ended whatever was running; a restart threw it away.
            const ends =
                own.command === 'stop' && control.kind === 'done'
                    ? 'done'
                    : own.command === 'restart' && control.kind === 'ok'
                      ? 'expired'
                      : null;
            if (ends) {
                for (const other of await model.endActiveCommands(device.device_id, ends, own.command_id)) {
                    emitDeviceCommand(io, withCode(other));
                }
            }
        }
        return;
    }

    const line = await model.insertDiagLine(
        device.device_id,
        own?.command_id ?? null,
        own || message.commandId === null ? message.body : text.trim().slice(0, 300)
    );
    emitDeviceDiag(io, withCode(line));
}

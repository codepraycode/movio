import type { Server } from 'socket.io';
import type { UnitHealth } from '../../types';
import { emitToAdmins } from '../../shared/sockets/adminRoom';
import type { CommandRow, DiagRow } from './commands.types';

export interface DeviceHealthEvent {
    device_id: string;
    device_code: string;
    health: UnitHealth;
    health_at: Date;
    last_seen: Date;
    online: boolean;
}

/** A unit's new health report, to dashboard admins only (the `admins` room). */
export function emitDeviceHealth(io: Server | undefined, event: DeviceHealthEvent): void {
    emitToAdmins(io, 'device:health', event);
}

/** A remote check was sent, progressed or finished (admins only). */
export function emitDeviceCommand(
    io: Server | undefined,
    command: CommandRow & { device_code: string }
): void {
    emitToAdmins(io, 'device:command', command);
}

/** A line a unit sent back on its diag topic (admins only). */
export function emitDeviceDiag(
    io: Server | undefined,
    line: DiagRow & { device_code: string }
): void {
    emitToAdmins(io, 'device:diag', line);
}

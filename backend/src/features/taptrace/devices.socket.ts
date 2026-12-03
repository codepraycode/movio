import type { Server } from 'socket.io';
import type { UnitHealth } from '../../types';
import { emitToAdmins } from '../../shared/sockets/adminRoom';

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

import type { Server } from 'socket.io';

/** Emitted after every successful tap so live clients update occupancy instantly. */
export interface PassengerUpdatePayload {
    trip_id: string;
    passenger_count: number; // riders on this trip (one per account; there is no tap-out)
    action: 'tap_in'; // only a new boarding changes the count
    // No student name: this event goes to every connected client, including the public site.
}

export function emitPassengerUpdate(io: Server | undefined, payload: PassengerUpdatePayload): void {
    io?.emit('trip:passengers', payload);
}

import type { Server, Socket } from 'socket.io';
import { findAccessById } from '../../features/admins/admins.model';

// Events meant for dashboard admins only (a unit's health, for example) go to this room
// instead of to every client like the map's events.
export const ADMINS_ROOM = 'admins';

/**
 * Puts a connection in the admins room when it connected with an admin's token AND the
 * database still says that account is an admin (the same two checks as the REST admin
 * routes). Checked once, at connection: an admin whose right is removed keeps receiving
 * until their socket reconnects (it carries only unit health, not card or account data).
 */
export async function joinAdminsRoom(socket: Socket): Promise<void> {
    const user = socket.data.user as { user_id: string; is_admin: boolean } | undefined;
    if (!user?.is_admin) return;
    try {
        const account = await findAccessById(user.user_id);
        if (account?.is_admin) await socket.join(ADMINS_ROOM);
    } catch {
        // A database hiccup: stay out of the room. The page's polling covers it.
    }
}

export function emitToAdmins(io: Server | undefined, event: string, payload: unknown): void {
    io?.to(ADMINS_ROOM).emit(event, payload);
}

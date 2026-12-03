import type { Server, Socket } from 'socket.io';
import { findAccessById } from '../admins/admins.model';
import { ID_PATTERN } from '../taptrace/devices.types';
import { findSessionById } from './cards.model';
import type { EnrolEndReason } from './cards.types';

// Card UIDs and account names are private, so these events do NOT go to every client
// like the map's. Only an admin's socket may join a session's room (below), and the
// events go to that room alone.
const roomOf = (sessionId: string) => `enrol:${sessionId}`;

export function emitEnrolTap(
    io: Server | undefined,
    tap: { session_id: string; uid: string; count: number; linked_to: string | null }
): void {
    io?.to(roomOf(tap.session_id)).emit('enrol:tap', tap);
}

export function emitEnrolEnded(
    io: Server | undefined,
    sessionId: string,
    reason: EnrolEndReason
): void {
    io?.to(roomOf(sessionId)).emit('enrol:ended', { session_id: sessionId, reason });
}

/**
 * Client event  enrol:join <session_id>  (acknowledged with {ok, error?}).
 * The socket must have connected with an admin's token, and the database must still
 * say that account is an admin (the same two checks the REST admin routes make).
 */
export function registerEnrolHandlers(socket: Socket): void {
    socket.on('enrol:join', async (sessionId: unknown, ack?: (reply: JoinReply) => void) => {
        const reply = await tryJoin(socket, sessionId);
        ack?.(reply);
    });
}

interface JoinReply {
    ok: boolean;
    error?: string;
}

async function tryJoin(socket: Socket, sessionId: unknown): Promise<JoinReply> {
    const user = socket.data.user as { user_id: string; is_admin: boolean } | undefined;
    if (!user?.is_admin) return { ok: false, error: 'admin only' };
    if (typeof sessionId !== 'string' || !ID_PATTERN.test(sessionId)) {
        return { ok: false, error: 'not a session id' };
    }
    try {
        const account = await findAccessById(user.user_id);
        if (!account?.is_admin) return { ok: false, error: 'admin only' };
        if (!(await findSessionById(sessionId))) return { ok: false, error: 'no such session' };
    } catch {
        return { ok: false, error: 'could not check' };
    }
    await socket.join(roomOf(sessionId));
    return { ok: true };
}

import type { Server } from 'socket.io';
import { socketAuth } from './socketAuth';
import { logger } from '../utils/logger';
import { joinAdminsRoom } from './adminRoom';
import { registerEnrolHandlers } from '../../features/cards/cards.socket';

/**
 * Attaches Socket.io to the HTTP server. Kept intentionally thin for now -
 * feature-specific emits live next to their feature (e.g.
 * features/tracking/tracking.socket.ts), not here.
 * Extend this file when you add rooms (e.g. per-route channels) in FE-3/MOB-2.
 */
export function initSocketManager(io: Server): void {
    io.use(socketAuth);

    io.on('connection', (socket) => {
        logger.info(`Client connected: ${socket.id}`);
        registerEnrolHandlers(socket); // private rooms: admins only
        void joinAdminsRoom(socket); // admins also get unit health
        socket.on('disconnect', () => {
            logger.info(`Client disconnected: ${socket.id}`);
        });
    });
}

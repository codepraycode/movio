import type { Request, Response, NextFunction } from 'express';
import type { Server } from 'socket.io';
import * as cardsService from './cards.service';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import type { LinkCardDto, StartEnrolDto } from './cards.types';

// The socket server is attached to the app in server.ts. Reading sessions tell their screen
// through it; without it (a test of the controller alone) nothing is emitted.
const ioOf = (req: Request) => req.app.get('io') as Server | undefined;

/** POST /api/v1/admin/enrol-sessions  {device_id}  - admin JWT required. */
export async function startSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const { device_id } = req.body as StartEnrolDto;
        const session = await cardsService.startSession(ioOf(req), device_id, req.user!.user_id);
        sendSuccess(res, session, 'Reading cards', 201);
    } catch (err) {
        next(err);
    }
}

/** GET /api/v1/admin/enrol-sessions/:id - the session and each card's tap count. */
export async function getSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await cardsService.getSession(ioOf(req), req.params.id), 'Session retrieved');
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/enrol-sessions/:id/stop */
export async function stopSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await cardsService.stopSession(ioOf(req), req.params.id), 'Reading stopped');
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/enrol-sessions/:id/extend */
export async function extendSession(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        sendSuccess(res, await cardsService.extendSession(ioOf(req), req.params.id), 'Reading extended');
    } catch (err) {
        next(err);
    }
}

/** GET /api/v1/admin/cards?search= - the cards that work now. */
export async function listCards(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
        sendSuccess(res, await cardsService.listCards(search || undefined), 'Cards retrieved');
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/cards  {uid, user_id, session_id} */
export async function linkCard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const card = await cardsService.linkCard(req.user!.user_id, req.body as LinkCardDto);
        sendSuccess(res, card, 'Card linked', 201);
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/cards/:id/unlink */
export async function unlinkCard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const card = await cardsService.unlinkCard(req.user!.user_id, req.params.id);
        sendSuccess(res, card, 'Card unlinked');
    } catch (err) {
        next(err);
    }
}

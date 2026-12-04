import type { Request, Response, NextFunction } from 'express';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import * as replays from './replays.service';
import type { StartReplayDto } from './replays.types';

/** GET /api/v1/admin/replays - running replays and the recorded trips that can be replayed. */
export async function getReplays(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await replays.getReplayState(), 'Replays retrieved');
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/replays {trip_id} - replay a finished real trip on every map. */
export async function startReplay(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const { trip_id } = req.body as StartReplayDto;
        sendSuccess(res, await replays.startReplay(trip_id, req.user!.user_id), 'Replay started', 201);
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/replays/:id/stop */
export async function stopReplay(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        await replays.stopReplay(req.params.id, req.user!.user_id);
        sendSuccess(res, null, 'Replay stopped');
    } catch (err) {
        next(err);
    }
}

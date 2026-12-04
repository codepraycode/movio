import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { getReplays, startReplay, stopReplay } from './replays.controller';
import { StartReplayDto } from './replays.types';

// Replays decide what the public maps show, so only the super admin runs them
// (engineer's decision, 4 Dec 2026). Mounted at /api/v1/admin/replays in app.ts.
export const adminReplaysRouter = Router();
adminReplaysRouter.get('/', requireAuth, requireSuperAdmin, getReplays);
adminReplaysRouter.post('/', requireAuth, requireSuperAdmin, validateDto(StartReplayDto), startReplay);
adminReplaysRouter.post('/:id/stop', requireAuth, requireSuperAdmin, stopReplay);

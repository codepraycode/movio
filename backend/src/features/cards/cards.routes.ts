import { Router } from 'express';
import {
    extendSession,
    getSession,
    linkCard,
    listCards,
    startSession,
    stopSession,
    unlinkCard,
} from './cards.controller';
import { requireAuth, requireAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { LinkCardDto, StartEnrolDto } from './cards.types';

// Admin-only, mounted at /api/v1/admin/enrol-sessions in app.ts
export const adminEnrolRouter = Router();
adminEnrolRouter.post('/', requireAuth, requireAdmin, validateDto(StartEnrolDto), startSession);
adminEnrolRouter.get('/:id', requireAuth, requireAdmin, getSession);
adminEnrolRouter.post('/:id/stop', requireAuth, requireAdmin, stopSession);
adminEnrolRouter.post('/:id/extend', requireAuth, requireAdmin, extendSession);

// Admin-only, mounted at /api/v1/admin/cards in app.ts
export const adminCardsRouter = Router();
adminCardsRouter.get('/', requireAuth, requireAdmin, listCards);
adminCardsRouter.post('/', requireAuth, requireAdmin, validateDto(LinkCardDto), linkCard);
adminCardsRouter.post('/:id/unlink', requireAuth, requireAdmin, unlinkCard);

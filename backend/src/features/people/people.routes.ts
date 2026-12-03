import { Router } from 'express';
import { getSummary, listPeople } from './people.controller';
import { requireAuth, requireSuperAdmin } from '../../shared/middlewares/auth.middleware';

// Everyone who joined MovIO, with their contact details: super admin only.
// Mounted at /api/v1/admin/people in app.ts.
export const adminPeopleRouter = Router();
adminPeopleRouter.get('/summary', requireAuth, requireSuperAdmin, getSummary);
adminPeopleRouter.get('/', requireAuth, requireSuperAdmin, listPeople);

import { Router } from 'express';
import { addAdmin, listAdmins, removeAdmin } from './admins.controller';
import { requireAuth, requireSuperAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { AddAdminDto } from './admins.types';

// Who may use the dashboard. Mounted at /api/v1/admin/admins in app.ts.
export const adminAccessRouter = Router();
adminAccessRouter.get('/', requireAuth, requireSuperAdmin, listAdmins);
adminAccessRouter.post('/', requireAuth, requireSuperAdmin, validateDto(AddAdminDto), addAdmin);
adminAccessRouter.delete('/:id', requireAuth, requireSuperAdmin, removeAdmin);

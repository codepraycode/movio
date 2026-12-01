import { Router } from 'express';
import { getMe, listUsers, updateMe } from './users.controller';
import { requireAdmin, requireAuth } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { UpdateProfileDto } from './users.types';

// A user's own account, mounted at /api/v1/users in app.ts. The user id always
// comes from the token, never from the request, so nobody can edit someone else.
const router = Router();
router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, validateDto(UpdateProfileDto), updateMe);
export default router;

// Admin-only, mounted at /api/v1/admin/users in app.ts
export const adminUsersRouter = Router();
adminUsersRouter.get('/', requireAuth, requireAdmin, listUsers);

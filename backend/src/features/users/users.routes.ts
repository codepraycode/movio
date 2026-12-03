import { Router } from 'express';
import {
    changeRole,
    getMe,
    getMyCredentials,
    getMyPhone,
    linkMyPhone,
    listUsers,
    unlinkMyPhone,
    updateMe,
} from './users.controller';
import { requireAdmin, requireAuth, requireSuperAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { ChangeRoleDto, UpdateProfileDto } from './users.types';
import { deleteMyPushToken, saveMyPushToken } from '../push/push.controller';
import { PushTokenDto } from '../push/push.types';

// A user's own account, mounted at /api/v1/users in app.ts. The user id always
// comes from the token, never from the request, so nobody can edit someone else.
const router = Router();
router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, validateDto(UpdateProfileDto), updateMe);
// Everything that boards on my account (card + phone, masked).
router.get('/me/credentials', requireAuth, getMyCredentials);
// The phone that taps to board (Android HCE); see phone.service.ts.
router.get('/me/phone', requireAuth, getMyPhone);
router.post('/me/phone', requireAuth, linkMyPhone);
router.delete('/me/phone', requireAuth, unlinkMyPhone);
// This phone's push token (Firebase Cloud Messaging): tap results arrive as notifications.
router.post('/me/push-token', requireAuth, validateDto(PushTokenDto), saveMyPushToken);
router.delete('/me/push-token', requireAuth, validateDto(PushTokenDto), deleteMyPushToken);
export default router;

// Admin-only, mounted at /api/v1/admin/users in app.ts
export const adminUsersRouter = Router();
adminUsersRouter.get('/', requireAuth, requireAdmin, listUsers);
// A transport-desk role can add credit for cash, so only the super admin gives roles.
adminUsersRouter.patch(
    '/:id/role',
    requireAuth,
    requireSuperAdmin,
    validateDto(ChangeRoleDto),
    changeRole
);

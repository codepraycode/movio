import type { RequestHandler } from 'express';
import { verifyToken } from '../utils/jwt';
import { ForbiddenError, UnauthorizedError } from '../errors';
import { isSuperAdminEmail } from '../utils/superAdmin';
import { findAccessById } from '../../features/admins/admins.model';

/**
 * Requires a valid JWT in the Authorization: Bearer <token> header.
 * Attaches the decoded payload to req.user.
 */
export const requireAuth: RequestHandler = (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        next(new UnauthorizedError('Missing or malformed Authorization header'));
        return;
    }

    const token = header.split(' ')[1];
    try {
        req.user = verifyToken(token); // { user_id, role, iat, exp }
        next();
    } catch {
        next(new UnauthorizedError('Invalid or expired token'));
    }
};

/**
 * Use after requireAuth. Restricts a route to specific roles.
 * Example: router.post('/trips/start', requireAuth, requireRole('driver'), handler)
 */
export function requireRole(...allowedRoles: string[]): RequestHandler {
    return (req, _res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            next(new ForbiddenError('Forbidden - insufficient role'));
            return;
        }
        next();
    };
}

/**
 * Both must agree: the token says admin AND the database still does. The token
 * check stops an old token from gaining rights it wasn't issued with; the database
 * check makes a removal take effect on the very next request.
 */
function adminGuard(superAdminOnly: boolean): RequestHandler {
    return async (req, _res, next) => {
        try {
            if (req.user?.is_admin !== true) {
                throw new ForbiddenError('Forbidden - admin only');
            }
            const account = await findAccessById(req.user.user_id);
            if (!account) {
                throw new UnauthorizedError('This account no longer exists');
            }
            if (!account.is_admin) {
                throw new ForbiddenError('Forbidden - admin only');
            }
            if (superAdminOnly && !isSuperAdminEmail(account.email)) {
                throw new ForbiddenError('Forbidden - super admin only');
            }
            next();
        } catch (err) {
            next(err);
        }
    };
}

/**
 * Use after requireAuth. Any admin passes.
 * Example: router.get('/admin/x', requireAuth, requireAdmin, handler)
 */
export const requireAdmin: RequestHandler = adminGuard(false);

/** Use after requireAuth. Only the account named by SUPER_ADMIN_EMAIL passes. */
export const requireSuperAdmin: RequestHandler = adminGuard(true);

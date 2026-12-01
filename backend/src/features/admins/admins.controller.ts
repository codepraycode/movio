import type { Request, Response, NextFunction } from 'express';
import { isUUID } from 'class-validator';
import * as adminsService from './admins.service';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import { BadRequestError } from '../../shared/errors';
import type { AddAdminDto } from './admins.types';

/** GET /api/v1/admin/admins - super admin only. */
export async function listAdmins(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await adminsService.listAdmins(), 'Admins retrieved');
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/admins {email} - super admin only. */
export async function addAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const admin = await adminsService.addAdmin((req.body as AddAdminDto).email);
        sendSuccess(res, admin, 'Admin added');
    } catch (err) {
        next(err);
    }
}

/** DELETE /api/v1/admin/admins/:id - super admin only. Removes the right, not the account. */
export async function removeAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
    const userId = String(req.params.id);
    if (!isUUID(userId)) {
        next(new BadRequestError('Invalid user id'));
        return;
    }
    try {
        sendSuccess(res, await adminsService.removeAdmin(userId), 'Admin removed');
    } catch (err) {
        next(err);
    }
}

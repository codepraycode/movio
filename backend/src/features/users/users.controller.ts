import type { Request, Response, NextFunction } from 'express';
import * as usersModel from './users.model';
import * as usersService from './users.service';
import * as phoneService from './phone.service';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import { BadRequestError } from '../../shared/errors';
import { USER_ROLES } from '../../types';
import type { UserRole } from '../../types';
import type { ChangeRoleDto, UpdateProfileDto } from './users.types';

/**
 * GET /api/v1/admin/users?role=driver&search=ada
 * Admin JWT required. All are optional: omit them to list every user.
 * `without_card=1` keeps only accounts that have no active card.
 */
export async function listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const role = typeof req.query.role === 'string' ? req.query.role : undefined;

    if (role && !USER_ROLES.includes(role as UserRole)) {
        next(new BadRequestError(`Invalid role. Must be one of: ${USER_ROLES.join(', ')}`));
        return;
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    try {
        const users = await usersModel.listUsersByRole(
            role as UserRole | undefined,
            search,
            req.query.without_card === '1' // accounts with no active card: the Cards page's picker
        );
        sendSuccess(res, users, 'Users retrieved');
    } catch (err) {
        next(err);
    }
}

/** GET /api/v1/users/me - the signed-in user's own profile. */
export async function getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const profile = await usersService.getProfile(req.user!.user_id);
        sendSuccess(res, profile, 'Profile retrieved');
    } catch (err) {
        next(err);
    }
}

/** PATCH /api/v1/users/me - req.body is a validated UpdateProfileDto. */
export async function updateMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const profile = await usersService.updateProfile(
            req.user!.user_id,
            req.body as UpdateProfileDto
        );
        sendSuccess(res, profile, 'Profile updated');
    } catch (err) {
        next(err);
    }
}

/** PATCH /api/v1/admin/users/:id/role - super admin only. */
export async function changeRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const user = await usersService.changeRole(req.params.id, (req.body as ChangeRoleDto).role);
        sendSuccess(res, user, 'Role changed');
    } catch (err) {
        next(err);
    }
}

/** GET /api/v1/users/me/credentials - my card and phone (both masked), for "Ways to board". */
export async function getMyCredentials(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await phoneService.getMyCredentials(req.user!.user_id), 'Credentials');
    } catch (err) {
        next(err);
    }
}

/** GET /api/v1/users/me/phone - is a phone linked to my account? */
export async function getMyPhone(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await phoneService.getPhone(req.user!.user_id), 'Phone status');
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/users/me/phone - link the calling phone; replaces any older phone. */
export async function linkMyPhone(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await phoneService.linkPhone(req.user!.user_id), 'Phone linked', 201);
    } catch (err) {
        next(err);
    }
}

/** DELETE /api/v1/users/me/phone - stop the linked phone from boarding. */
export async function unlinkMyPhone(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await phoneService.unlinkPhone(req.user!.user_id), 'Phone unlinked');
    } catch (err) {
        next(err);
    }
}

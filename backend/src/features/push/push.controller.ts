import type { NextFunction, Request, Response } from 'express';
import * as pushModel from './push.model';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import type { PushTokenDto } from './push.types';

/** POST /api/v1/users/me/push-token - the app registers this phone after sign-in. */
export async function saveMyPushToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        await pushModel.upsertToken(req.user!.user_id, (req.body as PushTokenDto).token);
        sendSuccess(res, null, 'Push token saved');
    } catch (err) {
        next(err);
    }
}

/** DELETE /api/v1/users/me/push-token - sign-out: this phone stops getting this account's pushes. */
export async function deleteMyPushToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        await pushModel.deleteToken(req.user!.user_id, (req.body as PushTokenDto).token);
        sendSuccess(res, null, 'Push token removed');
    } catch (err) {
        next(err);
    }
}

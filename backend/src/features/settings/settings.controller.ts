import type { Request, Response, NextFunction } from 'express';
import * as settingsService from './settings.service';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import type { SustainabilityDto, UpdateRulesDto } from './settings.types';

/** GET /api/v1/admin/settings */
export async function getSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(res, await settingsService.getSettings(), 'Settings retrieved');
    } catch (err) {
        next(err);
    }
}

/** PATCH /api/v1/admin/settings - fare and tap rules (super admin). */
export async function updateRules(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { fare_naira, repeat_tap_seconds } = req.body as UpdateRulesDto;

    try {
        const settings = await settingsService.updateRules(
            { fare_naira, repeat_tap_seconds },
            req.user!.user_id
        );
        sendSuccess(res, settings, 'Settings saved');
    } catch (err) {
        next(err);
    }
}

/** PUT /api/v1/admin/settings/sustainability - the fuel assumptions (any admin). */
export async function updateSustainability(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const settings = await settingsService.updateSustainability(
            req.body as SustainabilityDto,
            req.user!.user_id
        );
        sendSuccess(res, settings, 'Assumptions saved');
    } catch (err) {
        next(err);
    }
}

import { Router } from 'express';
import { getSettings, updateRules, updateSustainability } from './settings.controller';
import { requireAdmin, requireAuth, requireSuperAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { SustainabilityDto, UpdateRulesDto } from './settings.types';

// Mounted at /api/v1/admin/settings in app.ts. Every admin may look; rules that move
// money or charge students are the super admin's.
export const adminSettingsRouter = Router();
adminSettingsRouter.get('/', requireAuth, requireAdmin, getSettings);
adminSettingsRouter.patch(
    '/',
    requireAuth,
    requireSuperAdmin,
    validateDto(UpdateRulesDto),
    updateRules
);
adminSettingsRouter.put(
    '/sustainability',
    requireAuth,
    requireAdmin,
    validateDto(SustainabilityDto),
    updateSustainability
);

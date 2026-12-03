import { Router } from 'express';
import {
    getRidershipReport,
    getOperations,
    getFinance,
    getSustainability,
    getUsers,
} from './reports.controller';
import { requireAuth, requireAdmin } from '../../shared/middlewares/auth.middleware';

// Admin-only, mounted at /api/v1/admin/reports in app.ts
export const adminReportsRouter = Router();
adminReportsRouter.get('/ridership', requireAuth, requireAdmin, getRidershipReport);
adminReportsRouter.get('/operations', requireAuth, requireAdmin, getOperations);
adminReportsRouter.get('/finance', requireAuth, requireAdmin, getFinance);
adminReportsRouter.get('/sustainability', requireAuth, requireAdmin, getSustainability);
adminReportsRouter.get('/users', requireAuth, requireAdmin, getUsers);

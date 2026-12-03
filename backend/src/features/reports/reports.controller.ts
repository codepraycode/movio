import type { Request, Response, NextFunction } from 'express';
import { getRidershipReport as runGetRidershipReport } from './reports.service';
import { parsePeriod, type ReportPeriod } from './period';
import { getOperationsReport } from './operations.service';
import { getFinanceReport } from './finance.service';
import { getSustainabilityReport } from './sustainability.service';
import { getUsersReport } from './users.service';
import { sendSuccess } from '../../shared/utils/ApiResponse';

/**
 * GET /api/v1/admin/reports/ridership?groupBy=route|vehicle|day
 * Admin JWT required.
 */
export async function getRidershipReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    const groupBy = typeof req.query.groupBy === 'string' ? req.query.groupBy : undefined;

    try {
        const report = await runGetRidershipReport(groupBy);
        sendSuccess(res, report, 'Ridership report retrieved');
    } catch (err) {
        next(err);
    }
}

// The dashboard reports differ only in what they compute.
function periodReport(build: (period: ReportPeriod) => Promise<unknown>, message: string) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            sendSuccess(res, await build(parsePeriod(req.query.days)), message);
        } catch (err) {
            next(err);
        }
    };
}

/** GET /api/v1/admin/reports/operations?days=30|all */
export const getOperations = periodReport(getOperationsReport, 'Operations report retrieved');

/** GET /api/v1/admin/reports/finance?days=30|all */
export const getFinance = periodReport(getFinanceReport, 'Finance report retrieved');

/** GET /api/v1/admin/reports/sustainability?days=30|all */
export const getSustainability = periodReport(
    getSustainabilityReport,
    'Sustainability report retrieved'
);

/** GET /api/v1/admin/reports/users?days=30|all */
export const getUsers = periodReport(getUsersReport, 'Users report retrieved');

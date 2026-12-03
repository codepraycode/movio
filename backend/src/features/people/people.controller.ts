import type { Request, Response, NextFunction } from 'express';
import { BadRequestError } from '../../shared/errors';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import { parsePeriod } from '../reports/period';
import { KINDS, STAGES, type PersonKind, type PersonStage } from './people.model';
import { getPeoplePage, getPeopleSummary } from './people.service';

/** GET /api/v1/admin/people/summary?days=30|all. Super admin only. */
export async function getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        sendSuccess(
            res,
            await getPeopleSummary(parsePeriod(req.query.days)),
            'People summary retrieved'
        );
    } catch (err) {
        next(err);
    }
}

// A query value from a fixed list, or the default when it's missing.
function oneOf<T extends string>(raw: unknown, allowed: readonly T[], name: string): T {
    if (raw === undefined || raw === '') return allowed[0];
    if (typeof raw !== 'string' || !allowed.includes(raw as T)) {
        throw new BadRequestError(`${name} must be one of: ${allowed.join(', ')}`);
    }
    return raw as T;
}

/**
 * GET /api/v1/admin/people?days=30|all&search=&kind=&stage=&page=1. Super admin only:
 * it shows people's emails, phone numbers and matric numbers.
 * `days` keeps the accounts that joined in that period; newest first, 50 a page.
 */
export async function listPeople(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const kind = oneOf(req.query.kind, Object.keys(KINDS) as PersonKind[], 'kind');
        const stage = oneOf(req.query.stage, Object.keys(STAGES) as PersonStage[], 'stage');
        const page = req.query.page === undefined ? 1 : Number(req.query.page);
        if (!Number.isInteger(page) || page < 1 || page > 10_000) {
            throw new BadRequestError('page must be a whole number from 1');
        }
        const search =
            typeof req.query.search === 'string' && req.query.search.trim()
                ? req.query.search.trim().slice(0, 100)
                : null;

        const result = await getPeoplePage(parsePeriod(req.query.days), {
            search,
            kind,
            stage,
            page,
        });
        sendSuccess(res, result, 'People retrieved');
    } catch (err) {
        next(err);
    }
}

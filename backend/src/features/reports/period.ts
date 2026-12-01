import { BadRequestError } from '../../shared/errors';
import { campusDay, daysBetween, startOfPeriod } from '../../shared/utils/campusTime';

export interface ReportPeriod {
    days: number | null; // null = since the system started
    since: Date;
}

const DEFAULT_DAYS = 30;

/** `?days=7`, `?days=30`, ... or `?days=all`. */
export function parsePeriod(raw: unknown): ReportPeriod {
    if (raw === 'all') {
        return { days: null, since: new Date(0) };
    }
    const days = raw === undefined ? DEFAULT_DAYS : Number(raw);
    if (!Number.isInteger(days) || days < 1 || days > 366) {
        throw new BadRequestError('days must be a whole number from 1 to 366, or "all"');
    }
    return { days, since: startOfPeriod(days) };
}

/**
 * One entry per day of the period, filling the gaps with `blank`. For "all" the
 * series starts at the first day that has data.
 */
export function dailySeries<T extends { day: string }>(
    period: ReportPeriod,
    rows: T[],
    blank: (day: string) => T
): T[] {
    const today = campusDay(new Date());
    const first = period.days ? campusDay(period.since) : rows.map((r) => r.day).sort()[0];
    if (!first) return [];

    const byDay = new Map(rows.map((row) => [row.day, row]));
    return daysBetween(first, today).map((day) => byDay.get(day) ?? blank(day));
}

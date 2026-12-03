import * as peopleModel from './people.model';
import { dailySeries, type ReportPeriod } from '../reports/period';

export const PAGE_SIZE = 50;

/** Sign-up figures for the People page: who joined, and how far they have got. */
export async function getPeopleSummary(period: ReportPeriod) {
    // The same length of time just before the period, to compare against.
    const before = period.days
        ? new Date(period.since.getTime() - period.days * 24 * 60 * 60 * 1000)
        : null;

    const [totals, kinds, progress, days] = await Promise.all([
        peopleModel.joinTotals(period.since, before),
        peopleModel.joinerKinds(period.since),
        peopleModel.joinerProgress(period.since),
        peopleModel.joinsPerDay(period.since),
    ]);

    return {
        period: { days: period.days },
        totals,
        kinds,
        progress,
        daily: dailySeries(period, days, (day) => ({ day, joined: 0 })),
    };
}

export async function getPeoplePage(
    period: ReportPeriod,
    filter: {
        search: string | null;
        kind: peopleModel.PersonKind;
        stage: peopleModel.PersonStage;
        page: number;
    }
) {
    const { total, rows } = await peopleModel.listPeople({
        since: period.since,
        search: filter.search,
        kind: filter.kind,
        stage: filter.stage,
        limit: PAGE_SIZE,
        offset: (filter.page - 1) * PAGE_SIZE,
    });
    return { total, page: filter.page, page_size: PAGE_SIZE, people: rows };
}

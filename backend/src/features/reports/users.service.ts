import * as analyticsModel from './analytics.model';
import { dailySeries, type ReportPeriod } from './period';

/**
 * Who uses MovIO: accounts, how far passengers have got (card, top-up, first
 * ride), and who actually rode in the period. There is no "last login" record, so
 * "active" here means boarded, the one thing the system can prove.
 */
export async function getUsersReport(period: ReportPeriod) {
    const [accounts, progress, riders, days] = await Promise.all([
        analyticsModel.accountCounts(period.since),
        analyticsModel.passengerProgress(),
        analyticsModel.riderCounts(period.since),
        analyticsModel.userDays(period.since),
    ]);

    return {
        period: { days: period.days },
        accounts,
        progress,
        riders,
        daily: dailySeries(period, days, (day) => ({ day, new_accounts: 0, riders: 0 })),
    };
}

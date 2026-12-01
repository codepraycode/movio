import * as analyticsModel from './analytics.model';
import { dailySeries, type ReportPeriod } from './period';
import { getFareNaira } from '../settings/settings.service';
import { paystackMode } from '../../shared/utils/paystack';
import type { CreditTransactionType } from '../../types';

interface MoneyDay {
    day: string;
    cash_naira: number; // taken at the transport desk
    online_naira: number; // paid through Paystack
    ride_value_naira: number; // fare value of the boardings that day
}

const emptyDay = (day: string): MoneyDay => ({
    day,
    cash_naira: 0,
    online_naira: 0,
    ride_value_naira: 0,
});

/**
 * Two different things, kept apart: money RECEIVED (top-ups) and rides TAKEN
 * (credits spent). The gap between them is credit people have paid for and not used.
 */
export async function getFinanceReport(period: ReportPeriod) {
    const fare = await getFareNaira();
    const [buckets, byRoute, byStaff, wallets] = await Promise.all([
        analyticsModel.moneyBuckets(period.since, fare),
        analyticsModel.revenueByRoute(period.since, fare),
        analyticsModel.cashByStaff(period.since, fare),
        analyticsModel.walletTotals(period.since),
    ]);

    const ofType = (type: CreditTransactionType) => buckets.filter((b) => b.type === type);
    const total = (type: CreditTransactionType, field: 'naira' | 'credits' | 'entries') =>
        ofType(type).reduce((n, b) => n + b[field], 0);

    const days = new Map<string, MoneyDay>();
    for (const bucket of buckets) {
        const day = days.get(bucket.day) ?? emptyDay(bucket.day);
        if (bucket.type === 'topup_cash') day.cash_naira += bucket.naira;
        if (bucket.type === 'topup_app') day.online_naira += bucket.naira;
        if (bucket.type === 'boarding_deduction') day.ride_value_naira -= bucket.naira;
        days.set(bucket.day, day);
    }

    const cash = total('topup_cash', 'naira');
    const online = total('topup_app', 'naira');

    return {
        period: { days: period.days },
        fare_naira: fare,
        paystack_mode: paystackMode(),
        totals: {
            received_naira: cash + online,
            cash_naira: cash,
            online_naira: online,
            credits_sold: total('topup_cash', 'credits') + total('topup_app', 'credits'),
            top_ups: total('topup_cash', 'entries') + total('topup_app', 'entries'),
            rides: total('boarding_deduction', 'entries'),
            ride_value_naira: 0 - total('boarding_deduction', 'naira'),
            ...wallets,
            outstanding_value_naira: wallets.outstanding_credits * fare,
            valued_at_todays_fare: buckets.reduce((n, b) => n + b.valued_at_todays_fare, 0),
        },
        daily: dailySeries(period, [...days.values()], emptyDay),
        by_route: byRoute,
        cash_by_staff: byStaff,
    };
}

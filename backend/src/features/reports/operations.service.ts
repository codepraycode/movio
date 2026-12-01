import * as analyticsModel from './analytics.model';
import { findTripFacts, type TripFacts } from './trip-facts.model';
import { dailySeries, type ReportPeriod } from './period';
import { campusDay } from '../../shared/utils/campusTime';

export interface Group {
    trips: number;
    boardings: number;
    distance_km: number;
    hours: number; // time on ended trips
}

const sum = <T>(rows: T[], value: (row: T) => number) => rows.reduce((n, r) => n + value(r), 0);

const average = (values: number[]) =>
    values.length ? sum(values, (v) => v) / values.length : null;

const minutesOf = (trip: TripFacts) =>
    trip.end_time ? (trip.end_time.getTime() - trip.start_time.getTime()) / 60_000 : 0;

function groupTrips(trips: TripFacts[]): Group {
    return {
        trips: trips.length,
        boardings: sum(trips, (t) => t.boardings),
        distance_km: sum(trips, (t) => t.distance_km),
        hours: sum(trips, minutesOf) / 60,
    };
}

/** Splits trips by a key, busiest first. */
export function groupBy(
    trips: TripFacts[],
    keyOf: (trip: TripFacts) => string
): (Group & { key: string; first: TripFacts })[] {
    const groups = new Map<string, TripFacts[]>();
    for (const trip of trips) {
        const key = keyOf(trip);
        groups.set(key, [...(groups.get(key) ?? []), trip]);
    }
    return [...groups]
        .map(([key, members]) => ({ key, first: members[0], ...groupTrips(members) }))
        .sort((a, b) => b.boardings - a.boardings || b.trips - a.trips);
}

/** Figures about trips alone, shared with the sustainability report. */
export function tripTotals(trips: TripFacts[]) {
    const ended = trips.filter((t) => t.status === 'completed');
    return {
        trips: trips.length,
        trips_ongoing: trips.filter((t) => t.status === 'active').length,
        ended_trips: ended.length,
        empty_trips: ended.filter((t) => t.boardings === 0).length, // nobody boarded
        avg_boardings_per_trip: average(ended.map((t) => t.boardings)),
        avg_trip_minutes: average(ended.map(minutesOf)),
        // 0.5 = at its fullest, the average trip had half its seats taken
        avg_peak_seat_share: average(
            ended.filter((t) => t.capacity > 0).map((t) => t.peak_aboard / t.capacity)
        ),
        trips_with_gps: trips.filter((t) => t.positions >= 2).length,
        positions: sum(trips, (t) => t.positions),
        distance_km: sum(trips, (t) => t.distance_km),
    };
}

export async function getOperationsReport(period: ReportPeriod) {
    const [trips, buckets, riders, complaints] = await Promise.all([
        findTripFacts(period.since),
        analyticsModel.boardingBuckets(period.since),
        analyticsModel.countRiders(period.since),
        analyticsModel.complaintCounts(period.since),
    ]);

    const days = new Map<string, { day: string; trips: number; boardings: number }>();
    const dayEntry = (day: string) => {
        const entry = days.get(day) ?? { day, trips: 0, boardings: 0 };
        days.set(day, entry);
        return entry;
    };
    for (const trip of trips) dayEntry(campusDay(trip.start_time)).trips += 1;
    for (const bucket of buckets) dayEntry(bucket.day).boardings += bucket.boardings;

    const hourly = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        boardings: sum(
            buckets.filter((b) => b.hour === hour),
            (b) => b.boardings
        ),
    }));

    const complaintsWith = (status: string) =>
        complaints.find((c) => c.status === status)?.total ?? 0;

    return {
        period: { days: period.days },
        totals: {
            ...tripTotals(trips),
            boardings: sum(buckets, (b) => b.boardings),
            riders,
        },
        daily: dailySeries(period, [...days.values()], (day) => ({ day, trips: 0, boardings: 0 })),
        hourly,
        by_route: groupBy(trips, (t) => t.route_name ?? 'No route').map(
            ({ key, first: _first, ...group }) => ({ route_name: key, ...group })
        ),
        by_vehicle: groupBy(trips, (t) => t.plate_number).map(({ key, first, ...group }) => ({
            plate_number: key,
            vehicle_type: first.vehicle_type,
            ...group,
        })),
        complaints: {
            open: complaintsWith('open'),
            under_review: complaintsWith('under_review'),
            resolved: complaintsWith('resolved'),
            naming_a_trip: sum(complaints, (c) => c.naming_a_trip),
        },
    };
}

// Reports are read in Nigeria, so a "day" is a Nigerian calendar day. Nigeria is
// UTC+1 all year (no daylight saving), so a fixed offset is exact.
const OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const campusTime = (date: Date) => new Date(date.getTime() + OFFSET_MS);

/** "2026-12-01" */
export const campusDay = (date: Date): string => campusTime(date).toISOString().slice(0, 10);

/** The instant the first of the last `days` days began (days = 1 means today). */
export function startOfPeriod(days: number, now: Date = new Date()): Date {
    const todayStarted = Date.parse(`${campusDay(now)}T00:00:00Z`) - OFFSET_MS;
    return new Date(todayStarted - (days - 1) * DAY_MS);
}

/** Every day from `first` to `last` inclusive, so charts show the quiet days too. */
export function daysBetween(first: string, last: string): string[] {
    const days: string[] = [];
    for (let t = Date.parse(first); t <= Date.parse(last); t += DAY_MS) {
        days.push(new Date(t).toISOString().slice(0, 10));
    }
    return days;
}

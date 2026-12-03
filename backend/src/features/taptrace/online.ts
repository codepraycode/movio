// "Online" is worked out when it is asked for, never stored: a unit is online when we have
// heard ANY message from it (status, record, health) within this long. Firmware 12 sends
// `health` every 60 s, so 3 minutes means "missed about three". Firmware 11 sends no health,
// so for it "online" only holds while it is sending records (a trip) or just after it connects.
export const ONLINE_WITHIN_MS = 3 * 60 * 1000;

export function isOnline(lastSeen: Date | null, nowMs: number = Date.now()): boolean {
    return lastSeen !== null && nowMs - lastSeen.getTime() <= ONLINE_WITHIN_MS;
}

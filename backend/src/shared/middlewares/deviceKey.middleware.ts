import { timingSafeEqual } from 'crypto';
import type { RequestHandler } from 'express';
import { env } from '../../config/env.config';
import { UnauthorizedError } from '../errors';

/** Equal strings, compared in constant time so the response time doesn't leak the key. */
function sameKey(given: string, expected: string): boolean {
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * For the HTTP endpoints a device (not a person) calls: the request must carry the
 * x-device-key header equal to DEVICE_API_KEY.
 *
 * - Key set: header must match, otherwise 401.
 * - Key not set, development: let it through (the start-up log already warned).
 * - Key not set, production: 401 for everyone, so a forgotten env var closes the door.
 */
export const requireDeviceKey: RequestHandler = (req, _res, next) => {
    if (!env.DEVICE_API_KEY) {
        if (env.IS_PRODUCTION) {
            next(new UnauthorizedError('Device access is not configured'));
            return;
        }
        next();
        return;
    }

    const given = req.header('x-device-key');
    if (!given || !sameKey(given, env.DEVICE_API_KEY)) {
        next(new UnauthorizedError('Missing or wrong device key'));
        return;
    }
    next();
};

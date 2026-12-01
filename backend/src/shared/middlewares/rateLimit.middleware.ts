import type { Request, RequestHandler } from 'express';
import { TooManyRequestsError } from '../errors';

interface RateLimitOptions {
    windowMs: number; // how long a count lasts
    max: number; // requests allowed per visitor in one window
    failuresOnly?: boolean; // count only requests we refused (4xx)
}

/**
 * The visitor's address. On Render, public requests arrive through Cloudflare,
 * which puts the real one in CF-Connecting-IP; req.ip there may be a proxy that
 * many visitors share. Without Cloudflare (local development) the header is
 * absent. A server that isn't behind Cloudflare must not trust it, because the
 * visitor could then type any value.
 */
function visitorAddress(req: Request): string {
    return req.get('cf-connecting-ip') ?? req.ip ?? 'unknown';
}

/**
 * A fixed-window request limit per visitor address. Each call makes its own
 * counter, so give each route its own.
 *
 * Counts live in memory: enough for our single backend instance, but they reset
 * on every restart. TODO: someone with many addresses (easy with IPv6) can get
 * round it.
 */
export function rateLimit({
    windowMs,
    max,
    failuresOnly = false,
}: RateLimitOptions): RequestHandler {
    const visitors = new Map<string, { count: number; resetAt: number }>();

    // Drop finished windows so the map can't grow for ever. unref(): this timer
    // alone shouldn't keep the process running.
    setInterval(() => {
        const now = Date.now();
        for (const [address, entry] of visitors) {
            if (entry.resetAt <= now) visitors.delete(address);
        }
    }, windowMs).unref();

    return (req, res, next) => {
        const address = visitorAddress(req);
        const now = Date.now();
        let entry = visitors.get(address);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            visitors.set(address, entry);
        }

        if (entry.count >= max) {
            res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
            const minutes = Math.ceil((entry.resetAt - now) / 60_000);
            next(
                new TooManyRequestsError(
                    `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
                )
            );
            return;
        }

        // Counted on arrival, so many requests sent at once can't all slip through.
        entry.count += 1;
        if (failuresOnly) {
            const counted = entry;
            res.on('finish', () => {
                // Give it back unless we refused it. Our own errors (5xx) aren't guesses.
                if (res.statusCode < 400 || res.statusCode >= 500) counted.count -= 1;
            });
        }
        next();
    };
}

import * as settingsModel from './settings.model';
import { env } from '../../config/env.config';
import { paystackMode } from '../../shared/utils/paystack';
import { bridgeStatus } from '../taptrace/bridge-status';
import type { SustainabilityAssumptions } from '../../types';
import type { SettingsRow, SettingsView } from './settings.types';

// Every tap needs the fare and the repeat-tap window, so they are kept in memory
// instead of being read each time (tap speed matters). A change made on the
// dashboard clears the copy at once; a change typed into the database is picked up
// within a minute.
const CACHE_MS = 60_000;

const DEFAULTS: SettingsRow = {
    fare_naira: null,
    repeat_tap_seconds: 30,
    sustainability: {},
    updated_at: null,
    updated_by_name: null,
};

let cache: { readAt: number; row: SettingsRow } | undefined;

async function current(): Promise<SettingsRow> {
    if (!cache || Date.now() - cache.readAt > CACHE_MS) {
        cache = { readAt: Date.now(), row: (await settingsModel.readSettings()) ?? DEFAULTS };
    }
    return cache.row;
}

/** ₦ for one Transit Credit (one boarding). */
export async function getFareNaira(): Promise<number> {
    return (await current()).fare_naira ?? env.FARE_NAIRA;
}

/** A second tap of a card on the same trip within this time counts as the same tap. */
export async function getRepeatTapMs(): Promise<number> {
    return (await current()).repeat_tap_seconds * 1000;
}

export async function getSustainabilityAssumptions(): Promise<SustainabilityAssumptions> {
    return (await current()).sustainability;
}

export async function getSettings(): Promise<SettingsView> {
    cache = undefined; // the settings screen always shows what is in the database
    const row = await current();
    return {
        fare_naira: row.fare_naira ?? env.FARE_NAIRA,
        fare_source: row.fare_naira === null ? 'server_default' : 'settings',
        server_default_fare_naira: env.FARE_NAIRA,
        repeat_tap_seconds: row.repeat_tap_seconds,
        sustainability: row.sustainability,
        updated_at: row.updated_at,
        updated_by_name: row.updated_by_name,
        system: {
            taptrace_bridge: bridgeStatus(),
            paystack: paystackMode(),
            super_admin_configured: env.SUPER_ADMIN_EMAIL !== '',
            cors_restricted: env.CORS_ORIGINS.length > 0,
        },
    };
}

export async function updateRules(
    patch: settingsModel.RulesPatch,
    userId: string
): Promise<SettingsView> {
    await settingsModel.saveRules(patch, userId);
    return getSettings();
}

export async function updateSustainability(
    assumptions: SustainabilityAssumptions,
    userId: string
): Promise<SettingsView> {
    await settingsModel.saveSustainability(assumptions, userId);
    return getSettings();
}

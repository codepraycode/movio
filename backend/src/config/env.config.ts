import 'dotenv/config';
import { logger } from '../shared/utils/logger';

// Vars the app cannot run without - fail fast at startup rather than surface
// confusing downstream errors (e.g. a DB pool that never connects, tokens
// signed with 'undefined').
const REQUIRED_ENV_VARS = ['DATABASE_URL', 'JWT_SECRET'] as const;

const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);
if (missing.length > 0) {
    throw new Error(
        `Missing required environment variable(s): ${missing.join(', ')}. Check .env against .env.example.`
    );
}

export const env = {
    PORT: process.env.PORT || 4000,
    DATABASE_URL: process.env.DATABASE_URL as string,
    PGSSL: process.env.PGSSL === 'true',
    JWT_SECRET: process.env.JWT_SECRET as string,
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '12h',
    // The one super admin, who can give other accounts admin rights. The server
    // creates or updates this account at start-up (features/admins).
    SUPER_ADMIN_EMAIL: (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase(),
    SUPER_ADMIN_PASSWORD: process.env.SUPER_ADMIN_PASSWORD || '',
    // Only used when the account is first created.
    SUPER_ADMIN_USERNAME: (process.env.SUPER_ADMIN_USERNAME || 'admin').trim().toLowerCase(),
    // Shared secret the HTTP device endpoints (/boarding/authenticate, /tracking/update)
    // require in the x-device-key header. The real reader uses MQTT, not these. Unset =
    // open in development, closed in production (shared/middlewares/deviceKey.middleware.ts).
    DEVICE_API_KEY: process.env.DEVICE_API_KEY || '',
    IS_PRODUCTION: process.env.NODE_ENV === 'production',
    // Optional - MQTT client degrades gracefully when these are unset (TapTrace
    // parts aren't ordered yet, see AGENTS.md open items).
    MQTT_BROKER_URL: process.env.MQTT_BROKER_URL,
    MQTT_USERNAME: process.env.MQTT_USERNAME,
    MQTT_PASSWORD: process.env.MQTT_PASSWORD,
    // Optional at boot (the site runs fine without top-up configured, same
    // pattern as the MQTT vars) - a warning is logged below if missing, so it's
    // not a silent gap. Test-mode keys during development.
    PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY,
    PAYSTACK_PUBLIC_KEY: process.env.PAYSTACK_PUBLIC_KEY,
    // Push notifications: the Firebase service-account key (JSON, or that JSON base64-encoded,
    // which survives copy-paste into Render's dashboard better). Unset = no pushes; taps
    // still work. A SECRET: never commit it (shared/utils/fcm.ts).
    FCM_SERVICE_ACCOUNT_JSON: process.env.FCM_SERVICE_ACCOUNT_JSON || '',
    // ₦ per Transit Credit, used until the super admin sets a fare on the
    // dashboard (Settings). Flat fare per Ch.1/3 and the conference paper is
    // ₦200/trip = 1 credit. CONFIRM this is still current with the FUTA SUG
    // transport desk before relying on it — fares change (AGENTS.md open item).
    FARE_NAIRA: Number(process.env.FARE_NAIRA) || 200,
    // Browser origins allowed to call the API and open sockets, comma-separated
    // (e.g. the two Vercel URLs). Empty = allow any origin, which is fine for
    // local development but must be set in production (see docs/DEPLOYMENT.md).
    // Native clients (the Flutter app, TapTrace, Paystack) send no Origin
    // header, so CORS never blocks them either way.
    // The dashboard simulator (Dashboard > Simulator). LOCAL TESTING ONLY: never set it
    // on Render. Its trips are real rows, flagged is_simulated, and left out of reports.
    SIMULATOR_ENABLED: process.env.SIMULATOR_ENABLED === 'true',
    // Replays of recorded trips (Dashboard > Replays, super admin). Shown on every map
    // like live trips unless this is 'false', which keeps them for admins only.
    REPLAYS_PUBLIC: process.env.REPLAYS_PUBLIC !== 'false',
    CORS_ORIGINS: (process.env.CORS_ORIGINS || '')
        .split(',')
        .map((origin) => origin.trim().replace(/\/$/, ''))
        .filter(Boolean),
};

if (env.CORS_ORIGINS.length === 0) {
    logger.warn(
        'CORS_ORIGINS is not set - any website origin may call this API. Set it in production.'
    );
}

if (!env.SUPER_ADMIN_EMAIL && !env.SUPER_ADMIN_PASSWORD) {
    logger.warn(
        'SUPER_ADMIN_EMAIL is not set - there is no super admin, so admins can only be managed with `yarn admin`.'
    );
}

if (!env.DEVICE_API_KEY) {
    logger.warn(
        env.IS_PRODUCTION
            ? 'DEVICE_API_KEY is not set - the HTTP device endpoints refuse every request (the MQTT path is not affected).'
            : 'DEVICE_API_KEY is not set - the HTTP device endpoints are open (development only).'
    );
}

if (!env.PAYSTACK_SECRET_KEY) {
    // Not fatal — top-up endpoints just won't be usable until this is set.
    logger.warn(
        'PAYSTACK_SECRET_KEY is not set — website Transit Credit top-up is disabled. Set it in .env to enable /wallet/topup-app.'
    );
}

if (!env.FCM_SERVICE_ACCOUNT_JSON) {
    logger.warn('FCM_SERVICE_ACCOUNT_JSON is not set - tap results are not pushed to students\' phones.');
}

if (env.SIMULATOR_ENABLED) {
    logger.warn(
        'SIMULATOR_ENABLED is on - admins can run simulated trips. Local testing only, never in production.'
    );
}

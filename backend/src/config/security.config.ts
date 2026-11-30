import cors from 'cors';
import helmet from 'helmet';
import { env } from './env.config';

// One origin rule for both REST (here) and Socket.io (server.ts), so they can't drift apart.
// true = reflect any origin (local dev, when CORS_ORIGINS is unset); otherwise only the listed ones.
export const corsOrigin: string[] | true = env.CORS_ORIGINS.length > 0 ? env.CORS_ORIGINS : true;

export const corsMiddleware = cors({ origin: corsOrigin });
export const helmetMiddleware = helmet();

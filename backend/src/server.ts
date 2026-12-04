import 'reflect-metadata'; // required by class-validator/class-transformer decorators - must load first
import http from 'http';
import os from 'os';
import { Server } from 'socket.io';
import app from './app';
import { initSocketManager } from './shared/sockets/socketManager';
import { env } from './config/env.config';
import { logger } from './shared/utils/logger';
import { pool } from './config/db';
import { corsOrigin } from './config/security.config';
import { syncSuperAdmin } from './features/admins/admins.service';
import { startTaptraceBridge, stopTaptraceBridge } from './features/taptrace/bridge';
import { endOrphanedSimulations, stopAllSimulations } from './features/simulator/simulator.service';
import { startCommandExpiry } from './features/taptrace/commands.service';
import { startReplays, stopReplays } from './features/replays/replays.service';

const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: corsOrigin }, // same allow-list as REST (security.config.ts)
});

app.set('io', io);
initSocketManager(io);
startTaptraceBridge(io); // TapTrace readers over MQTT (off when MQTT_BROKER_URL is empty)
startCommandExpiry(io); // remote checks nobody answered become 'expired'
void startReplays(io); // recorded trips played again on the maps (features/replays)

server.listen(env.PORT, () => {
    const localhost = `http://localhost:${env.PORT}`;
    const networkIP = Object.values(os.networkInterfaces())
        .flat()
        .find((iface) => iface?.family === 'IPv4' && !iface.internal)?.address;
    const networkUrl = networkIP ? `http://${networkIP}:${env.PORT}` : 'unavailable';

    // Startup banner
    logger.info('═══════════════════════════════════════════════════════');
    logger.info('MovIO Backend Server Started');
    logger.info('═══════════════════════════════════════════════════════');
    logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
    logger.info(`Local Access: ${localhost}`);
    logger.info(`Network Access: ${networkUrl}`);
    logger.info('═══════════════════════════════════════════════════════');

    // A problem here is logged, not fatal: the rest of the API must still run.
    syncSuperAdmin()
        .then((outcome) => outcome && logger.info(outcome))
        .catch((err: Error) => logger.error('Super admin not set up: %s', err.message));

    if (env.SIMULATOR_ENABLED) {
        endOrphanedSimulations()
            .then((n) => n && logger.info(`Simulator: ended ${n} simulated trip(s) left by the last run`))
            .catch((err: Error) => logger.error('Simulator clean-up failed: %s', err.message));
    }
});

// Render sends SIGTERM before replacing the instance on every deploy (and when a
// free instance spins down). Stop taking new connections, close the DB pool, then exit,
// so in-flight requests (e.g. a boarding transaction) finish instead of being cut off.
let shuttingDown = false;
function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received - shutting down gracefully`);
    io.close();
    void stopTaptraceBridge();
    stopAllSimulations();
    stopReplays();
    server.close(() => {
        pool.end().finally(() => process.exit(0));
    });
    // Safety net: don't hang forever on a stuck connection.
    setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

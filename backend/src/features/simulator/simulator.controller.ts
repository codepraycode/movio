import type { Request, Response, NextFunction } from 'express';
import * as simulator from './simulator.service';
import { sendSuccess } from '../../shared/utils/ApiResponse';
import type { StartSimulationDto } from './simulator.types';

/** GET /api/v1/admin/simulator - is it on, and what is running. Answers even when off. */
export function getState(_req: Request, res: Response): void {
    sendSuccess(res, simulator.getState(), 'Simulator state');
}

/** POST /api/v1/admin/simulator/trips */
export async function start(req: Request, res: Response, next: NextFunction): Promise<void> {
    const { device_id, route_id, speed_kmh } = req.body as StartSimulationDto;
    try {
        const run = await simulator.startSimulation(req.app.get('io'), device_id, route_id, speed_kmh);
        sendSuccess(res, run, 'Simulated trip started', 201);
    } catch (err) {
        next(err);
    }
}

/** POST /api/v1/admin/simulator/trips/:id/end */
export async function end(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        await simulator.endSimulation(req.app.get('io'), req.params.id as string);
        sendSuccess(res, null, 'Simulated trip ended');
    } catch (err) {
        next(err);
    }
}

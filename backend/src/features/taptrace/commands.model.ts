import { query } from '../../config/db';
import {
    ANSWER_WITHIN_S,
    RETUNE_WITHIN_S,
    type CommandName,
    type CommandRow,
    type CommandStatus,
    type DiagRow,
} from './commands.types';

const COMMAND_COLUMNS = `command_id, device_id, command, args, status, requested_by, created_at, finished_at`;

// How many diag lines a unit keeps. Older ones are deleted when a new one arrives.
export const KEEP_DIAG_LINES = 500;

/** Records a command as sent. The one-running-diagnostic index may refuse it (error 23505). */
export async function insertCommand(
    deviceId: string,
    command: CommandName,
    args: number | null,
    adminId: string
): Promise<CommandRow> {
    const result = await query<CommandRow>(
        `INSERT INTO device_commands (device_id, command, args, requested_by)
         VALUES ($1, $2, $3, $4)
         RETURNING ${COMMAND_COLUMNS}`,
        [deviceId, command, args, adminId]
    );
    return result.rows[0];
}

export async function findCommand(commandId: number): Promise<CommandRow | undefined> {
    const result = await query<CommandRow>(
        `SELECT ${COMMAND_COLUMNS} FROM device_commands WHERE command_id = $1`,
        [commandId]
    );
    return result.rows[0];
}

export async function listCommands(deviceId: string, limit: number): Promise<CommandRow[]> {
    const result = await query<CommandRow>(
        `SELECT ${COMMAND_COLUMNS} FROM device_commands
         WHERE device_id = $1 ORDER BY command_id DESC LIMIT $2`,
        [deviceId, limit]
    );
    return result.rows;
}

/**
 * Moves a command to a new status, but only if it is in one of the statuses it may move
 * from (so a late answer can't reopen a command that already finished). Returns the row,
 * or undefined when nothing changed.
 */
export async function moveCommand(
    commandId: number,
    from: CommandStatus[],
    to: CommandStatus
): Promise<CommandRow | undefined> {
    const finished = to === 'done' || to === 'failed' || to === 'expired';
    const result = await query<CommandRow>(
        `UPDATE device_commands
         SET status = $3, finished_at = CASE WHEN $4::boolean THEN now() ELSE finished_at END
         WHERE command_id = $1 AND status = ANY($2::varchar[])
         RETURNING ${COMMAND_COLUMNS}`,
        [commandId, from, to, finished]
    );
    return result.rows[0];
}

/** Ends every other check still active on a unit (after a stop or a restart). */
export async function endActiveCommands(
    deviceId: string,
    to: 'done' | 'expired',
    exceptCommandId: number
): Promise<CommandRow[]> {
    const result = await query<CommandRow>(
        `UPDATE device_commands SET status = $3, finished_at = now()
         WHERE device_id = $1 AND command_id <> $2 AND status IN ('queued', 'sent', 'running')
         RETURNING ${COMMAND_COLUMNS}`,
        [deviceId, exceptCommandId, to]
    );
    return result.rows;
}

/**
 * Commands that were never answered, or that ran past their time, become 'expired'.
 * Not answered within 60 s of being sent; a running timed check (gps / nfc) lasts its
 * minutes plus 60 s (default 10); a retune gets 5 min; anything else 60 s once running.
 */
export async function expireStaleCommands(): Promise<(CommandRow & { device_code: string })[]> {
    const result = await query<CommandRow & { device_code: string }>(
        `UPDATE device_commands c SET status = 'expired', finished_at = now()
         FROM taptrace_devices d
         WHERE d.device_id = c.device_id
           AND ((c.status IN ('queued', 'sent')
                 AND c.created_at < now() - make_interval(secs => $1))
             OR (c.status = 'running' AND c.created_at < now() - make_interval(secs =>
                 CASE WHEN c.command IN ('gps', 'nfc') THEN COALESCE(c.args, 10) * 60 + $1
                      WHEN c.command = 'retune' THEN $2
                      ELSE $1 END)))
         RETURNING c.command_id, c.device_id, c.command, c.args, c.status, c.requested_by,
                   c.created_at, c.finished_at, d.device_code`,
        [ANSWER_WITHIN_S, RETUNE_WITHIN_S]
    );
    return result.rows;
}

/** Saves a line a unit sent, and drops that unit's lines beyond the newest KEEP_DIAG_LINES. */
export async function insertDiagLine(
    deviceId: string,
    commandId: number | null,
    line: string
): Promise<DiagRow> {
    const result = await query<DiagRow>(
        `INSERT INTO device_diag (device_id, command_id, line) VALUES ($1, $2, $3)
         RETURNING diag_id, device_id, command_id, line, received_at`,
        [deviceId, commandId, line]
    );
    await query(
        `DELETE FROM device_diag
         WHERE device_id = $1
           AND diag_id <= (SELECT diag_id FROM device_diag WHERE device_id = $1
                           ORDER BY diag_id DESC OFFSET $2 LIMIT 1)`,
        [deviceId, KEEP_DIAG_LINES]
    );
    return result.rows[0];
}

/** Lines newer than `since` (a diag_id), oldest first; with no `since`, the latest `limit`. */
export async function listDiagLines(
    deviceId: string,
    since: number | null,
    limit: number
): Promise<DiagRow[]> {
    const result = await query<DiagRow>(
        since === null
            ? `SELECT * FROM (
                   SELECT diag_id, device_id, command_id, line, received_at FROM device_diag
                   WHERE device_id = $1 ORDER BY diag_id DESC LIMIT $2
               ) latest ORDER BY diag_id`
            : `SELECT diag_id, device_id, command_id, line, received_at FROM device_diag
               WHERE device_id = $1 AND diag_id > $3 ORDER BY diag_id LIMIT $2`,
        since === null ? [deviceId, limit] : [deviceId, limit, since]
    );
    return result.rows;
}

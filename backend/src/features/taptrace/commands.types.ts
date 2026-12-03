import { IsIn, IsInt, IsOptional } from 'class-validator';

/**
 * The fixed list of remote checks (nothing else is ever sent to a unit). Firmware 12 answers
 * each on .../diag (docs/internal/plans/finish-line.md F4). `enrol` exists on the reader too but is
 * started by a card-reading session, not from the Checks dialog, so it is not here.
 */
export const COMMANDS = ['status', 'gps', 'nfc', 'test', 'retune', 'stop', 'restart'] as const;
export type CommandName = (typeof COMMANDS)[number];

/** Checks that put the reader in a maintenance mode: one at a time, and never during a trip. */
export const DIAGNOSTICS: readonly CommandName[] = ['gps', 'nfc', 'test', 'retune'];
/** Checks that take a number of minutes (the reader's default is 10). */
export const TIMED: readonly CommandName[] = ['gps', 'nfc'];
export const MINUTES = [5, 10];

export type CommandStatus = 'queued' | 'sent' | 'running' | 'done' | 'failed' | 'expired';

export class CommandDto {
    @IsIn(COMMANDS as unknown as string[], {
        message: `command must be one of: ${COMMANDS.join(', ')}`,
    })
    command!: CommandName;

    @IsOptional()
    @IsInt()
    @IsIn(MINUTES, { message: 'minutes must be 5 or 10' })
    args?: number;
}

export interface CommandRow {
    command_id: number;
    device_id: string;
    command: CommandName;
    args: number | null;
    status: CommandStatus;
    requested_by: string | null;
    created_at: Date;
    finished_at: Date | null;
}

export interface DiagRow {
    diag_id: number;
    device_id: string;
    command_id: number | null;
    line: string;
    received_at: Date;
}

/** What goes on the wire: "<id> <command>[ <minutes>]", e.g. "7 gps 10". */
export function commandText(row: Pick<CommandRow, 'command_id' | 'command' | 'args'>): string {
    return `${row.command_id} ${row.command}${row.args ? ` ${row.args}` : ''}`;
}

/** How long a command may go without finishing before it counts as expired (seconds). */
export const ANSWER_WITHIN_S = 60; // from sent to the unit's first answer
export const RETUNE_WITHIN_S = 300;

export type DiagControl = { kind: 'ok' } | { kind: 'done' } | { kind: 'err'; why: string };

export interface DiagMessage {
    commandId: number | null; // null = "-", an unsolicited line
    body: string;
    control: DiagControl | null; // set when the line only reports the command's progress
}

const MAX_LINE = 300;

/**
 * One line from a unit's .../diag topic: "<id> <text>", where <id> is the number of the
 * command it answers or "-" for a line nobody asked for. "ok", "done" and "err <why>" are
 * progress reports, anything else is output for the console. Returns null for a line that
 * isn't in this shape, or that holds control characters.
 */
export function parseDiagLine(text: string): DiagMessage | null {
    const match = /^(\d{1,9}|-)[ \t]+(\S.*)$/.exec(text.trim());
    if (!match) return null;
    const body = match[2].trim().slice(0, MAX_LINE);
    // eslint-disable-next-line no-control-regex
    if (/[\x00-\x08\x0b-\x1f\x7f]/.test(body)) return null;
    const commandId = match[1] === '-' ? null : Number(match[1]);
    let control: DiagControl | null = null;
    if (commandId !== null) {
        if (body === 'ok') control = { kind: 'ok' };
        else if (body === 'done') control = { kind: 'done' };
        else {
            const err = /^err(?:\s+(.*))?$/.exec(body);
            if (err) control = { kind: 'err', why: (err[1] ?? '').trim() };
        }
    }
    return { commandId, body, control };
}

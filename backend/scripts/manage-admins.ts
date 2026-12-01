/**
 * manage-admins.ts
 *
 * Manage dashboard admins from the terminal, directly against the database in
 * backend/.env. It calls the same service as the Admins page, so the same rules
 * apply (the super admin can't be removed). Whoever can run this already holds
 * the database password, which is why it asks for no login of its own.
 *
 * Usage:
 *   yarn admin list              # who is an admin
 *   yarn admin add <email>       # give an existing account admin rights
 *   yarn admin remove <email>    # take them away (the account stays)
 *   yarn admin sync              # create/update the super admin from SUPER_ADMIN_* now
 */

import { pool } from '../src/config/db';
import { env } from '../src/config/env.config';
import * as adminsService from '../src/features/admins/admins.service';
import * as authModel from '../src/features/auth/auth.model';

const [, , command, emailArg] = process.argv;

const USAGE = 'Usage: yarn admin list | add <email> | remove <email> | sync';

/** Host and database name only - never the user or password. */
function databaseName(): string {
    try {
        const url = new URL(env.DATABASE_URL);
        return `${url.host}${url.pathname}`;
    } catch {
        return '(could not read DATABASE_URL)';
    }
}

function requiredEmail(): string {
    if (!emailArg) throw new Error(USAGE);
    return emailArg.trim().toLowerCase();
}

async function list(): Promise<void> {
    const admins = await adminsService.listAdmins();
    if (admins.length === 0) {
        console.log('No admins yet.');
        return;
    }
    console.table(
        admins.map((a) => ({
            email: a.email,
            username: a.username,
            name: a.full_name ?? '—',
            level: a.is_super_admin ? 'super admin' : 'admin',
        }))
    );
}

async function add(): Promise<void> {
    const admin = await adminsService.addAdmin(requiredEmail());
    console.log(`${admin.email} is now an admin. They need to sign in again.`);
}

async function remove(): Promise<void> {
    const email = requiredEmail();
    const user = await authModel.findUserByEmail(email);
    if (!user) throw new Error('No account has that email.');
    await adminsService.removeAdmin(user.user_id);
    console.log(`${email} is no longer an admin.`);
}

async function sync(): Promise<void> {
    const outcome = await adminsService.syncSuperAdmin();
    console.log(outcome ?? 'SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD are not set in .env.');
}

async function main(): Promise<void> {
    const commands: Record<string, () => Promise<void>> = { list, add, remove, sync };
    const run = commands[command];
    if (!run) throw new Error(USAGE);
    console.log(`Database: ${databaseName()}`);
    await run();
}

main()
    .catch((err: Error) => {
        console.error(err.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());

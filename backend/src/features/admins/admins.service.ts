import bcrypt from 'bcryptjs';
import { isEmail } from 'class-validator';
import { DatabaseError } from 'pg';
import * as adminsModel from './admins.model';
import * as authModel from '../auth/auth.model';
import { hashPassword } from '../../shared/utils/password';
import { isSuperAdminEmail } from '../../shared/utils/superAdmin';
import { USERNAME_PATTERN, USERNAME_RULE } from '../../shared/utils/username';
import { env } from '../../config/env.config';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors';
import type { AdminAccount, AdminRow } from './admins.types';

// Longer than the sign-up minimum: this account controls who else gets in, and
// TODO: the login endpoint has no rate limit yet, so a short password could be guessed.
const MIN_SUPER_ADMIN_PASSWORD = 12;

function toAccount(row: AdminRow): AdminAccount {
    return { ...row, is_super_admin: isSuperAdminEmail(row.email) };
}

export async function listAdmins(): Promise<AdminAccount[]> {
    return (await adminsModel.listAdmins()).map(toAccount);
}

/** Gives an existing account dashboard access. It stays a normal account too. */
export async function addAdmin(email: string): Promise<AdminAccount> {
    const user = await authModel.findUserByEmail(email);
    if (!user) {
        throw new NotFoundError('No account has that email. Ask them to sign up in the app first.');
    }
    const changed = await adminsModel.setAdmin(user.user_id, true);
    if (!changed) {
        throw new ConflictError('That account is already an admin');
    }
    return toAccount(changed);
}

export async function removeAdmin(userId: string): Promise<AdminAccount> {
    const access = await adminsModel.findAccessById(userId);
    if (access && isSuperAdminEmail(access.email)) {
        throw new ForbiddenError(
            "The super admin can't be removed. It is set by SUPER_ADMIN_EMAIL."
        );
    }
    const changed = await adminsModel.setAdmin(userId, false);
    if (!changed) {
        throw new NotFoundError('That account is not an admin');
    }
    return toAccount(changed);
}

/**
 * Makes the database match SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD: creates the
 * account if it is missing, otherwise gives it admin rights and the password from
 * env. Env wins on purpose, so changing the variable is how you reset a forgotten
 * password. Safe to run on every start.
 *
 * Returns a sentence saying what happened, or null if no super admin is
 * configured. Throws if the configuration can't be applied.
 */
export async function syncSuperAdmin(): Promise<string | null> {
    const {
        SUPER_ADMIN_EMAIL: email,
        SUPER_ADMIN_PASSWORD: password,
        SUPER_ADMIN_USERNAME: username,
    } = env;

    if (!email && !password) return null;
    if (!email || !password) {
        throw new Error('Set both SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD, or neither.');
    }
    if (!isEmail(email)) {
        throw new Error('SUPER_ADMIN_EMAIL is not a valid email address.');
    }
    if (password.length < MIN_SUPER_ADMIN_PASSWORD) {
        throw new Error(
            `SUPER_ADMIN_PASSWORD must be at least ${MIN_SUPER_ADMIN_PASSWORD} characters.`
        );
    }

    const existing = await authModel.findUserByEmail(email);
    if (existing) {
        const samePassword = await bcrypt.compare(password, existing.password_hash);
        if (existing.is_admin && samePassword) {
            return `Super admin ready: ${email}`;
        }
        await adminsModel.setAdminAndPassword(existing.user_id, await hashPassword(password));
        return `Super admin updated from env (admin rights and password): ${email}`;
    }

    await createSuperAdmin(username, email, password);
    return `Super admin created: ${email} (username "${username}")`;
}

async function createSuperAdmin(username: string, email: string, password: string): Promise<void> {
    if (!USERNAME_PATTERN.test(username)) {
        throw new Error(`SUPER_ADMIN_USERNAME must be ${USERNAME_RULE}.`);
    }
    const passwordHash = await hashPassword(password);
    const client = await authModel.pool.connect();
    try {
        await client.query('BEGIN');
        const user = await authModel.insertUser(client, { username, email, passwordHash });
        await authModel.insertWallet(client, user.user_id); // every account has a wallet
        await adminsModel.markAdmin(client, user.user_id);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof DatabaseError && err.constraint === 'users_username_key') {
            throw new Error(
                `Username "${username}" belongs to another account. Set SUPER_ADMIN_USERNAME to a free one.`,
                { cause: err }
            );
        }
        throw err;
    } finally {
        client.release();
    }
}

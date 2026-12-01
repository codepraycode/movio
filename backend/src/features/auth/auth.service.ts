import bcrypt from 'bcryptjs';
import { DatabaseError } from 'pg';
import * as authModel from './auth.model';
import { signToken } from '../../shared/utils/jwt';
import { hashPassword } from '../../shared/utils/password';
import { isSuperAdminEmail } from '../../shared/utils/superAdmin';
import { ConflictError, UnauthorizedError } from '../../shared/errors';
import type { RegisterDto, LoginDto, AuthResult } from './auth.types';
import type { User } from '../../types';

function tokenFor({ user_id, role, is_admin }: Omit<User, 'password_hash'>): string {
    return signToken({ user_id, role, is_admin });
}

/**
 * Self-registration. Creates a user row and an empty Transit Credit wallet in
 * the same transaction.
 */
export async function registerUser(data: RegisterDto): Promise<AuthResult> {
    // Reserved for the account the server creates itself: otherwise whoever signed
    // up with this email first (say, right after a database reset) would hold it.
    if (isSuperAdminEmail(data.email)) {
        throw new ConflictError('An account with this email already exists');
    }

    const client = await authModel.pool.connect();
    try {
        await client.query('BEGIN');

        if (await authModel.isMatricNumber(client, data.username)) {
            throw new ConflictError('That username is already taken');
        }

        const passwordHash = await hashPassword(data.password);
        const user = await authModel.insertUser(client, {
            username: data.username,
            email: data.email,
            passwordHash,
        });
        await authModel.insertWallet(client, user.user_id);

        await client.query('COMMIT');

        return { user: { ...user, is_super_admin: false }, token: tokenFor(user) };
    } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof DatabaseError && err.code === '23505') {
            // unique_violation - say which field, so the user knows what to change
            throw new ConflictError(
                err.constraint === 'users_username_key'
                    ? 'That username is already taken'
                    : 'An account with this email already exists'
            );
        }
        throw err;
    } finally {
        client.release();
    }
}

/**
 * Works for every account, whatever its role.
 */
export async function loginUser({ email, password }: LoginDto): Promise<AuthResult> {
    const user = await authModel.findUserByEmail(email);
    if (!user) {
        throw new UnauthorizedError('Invalid email or password');
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
        throw new UnauthorizedError('Invalid email or password');
    }

    const { password_hash, ...safeUser } = user;
    return {
        user: { ...safeUser, is_super_admin: isSuperAdminEmail(user.email) },
        token: tokenFor(user),
    };
}

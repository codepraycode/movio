import bcrypt from 'bcryptjs';
import { DatabaseError } from 'pg';
import * as authModel from './auth.model';
import { signToken } from '../../shared/utils/jwt';
import { ConflictError, UnauthorizedError } from '../../shared/errors';
import type { RegisterDto, LoginDto, AuthResult } from './auth.types';

const SALT_ROUNDS = 10;

function tokenFor({ user_id, role, is_admin }: AuthResult['user']): string {
    return signToken({ user_id, role, is_admin });
}

/**
 * Self-registration. Creates a user row and an empty Transit Credit wallet in
 * the same transaction.
 */
export async function registerUser(data: RegisterDto): Promise<AuthResult> {
    const client = await authModel.pool.connect();
    try {
        await client.query('BEGIN');

        const passwordHash = await bcrypt.hash(data.password, SALT_ROUNDS);
        const user = await authModel.insertUser(client, {
            username: data.username,
            email: data.email,
            passwordHash,
        });
        await authModel.insertWallet(client, user.user_id);

        await client.query('COMMIT');

        return { user, token: tokenFor(user) };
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
    return { user: safeUser, token: tokenFor(user) };
}

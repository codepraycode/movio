import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 10;

/** The one place that decides how passwords are stored. */
export function hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, SALT_ROUNDS);
}

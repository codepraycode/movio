import { Transform, type TransformFnParams } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsNotIn, IsString, Matches, MinLength } from 'class-validator';
import type { User } from '../../types';
import { RESERVED_USERNAMES, USERNAME_PATTERN, USERNAME_RULE } from '../../shared/utils/username';

/** Trim and lowercase before validating; leaves non-strings for the validators to reject. */
export const toLowerTrimmed = ({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * Sign-up asks for these three only. Everything else (name, matric number, phone)
 * is added later with PATCH /users/me. There is deliberately no `role` or
 * `is_admin` here: validateDto drops unknown fields, so a client can't grant
 * itself rights.
 */
export class RegisterDto {
    @Transform(toLowerTrimmed)
    @Matches(USERNAME_PATTERN, { message: `username must be ${USERNAME_RULE}` })
    @IsNotIn(RESERVED_USERNAMES, { message: 'That username is not available' })
    username!: string;

    @Transform(toLowerTrimmed)
    @IsEmail()
    email!: string;

    @IsString()
    @MinLength(6)
    password!: string;
}

export class LoginDto {
    @Transform(toLowerTrimmed)
    @IsEmail()
    email!: string;

    @IsString()
    @IsNotEmpty()
    password!: string;
}

export interface AuthResult {
    // is_super_admin lets the dashboard show the Admins page; the server checks it again.
    user: Omit<User, 'password_hash'> & { is_super_admin: boolean };
    token: string;
}

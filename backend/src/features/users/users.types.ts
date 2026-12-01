import { Transform, type TransformFnParams } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { USER_ROLES } from '../../types';
import type { User, UserRole } from '../../types';

/** Trim; an empty string means "clear this field". */
const emptyToNull = ({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim() || null : value;

/**
 * PATCH /users/me. A field left out stays as it is; "" or null clears it.
 */
export class UpdateProfileDto {
    @Transform(emptyToNull)
    @IsOptional()
    @IsString()
    @MaxLength(150)
    full_name?: string | null;

    // No fixed format on purpose: undergraduate, postgraduate and older matric
    // numbers differ. Uppercased so the same number can't be claimed twice.
    @Transform((params) => {
        const value = emptyToNull(params);
        return typeof value === 'string' ? value.toUpperCase() : value;
    })
    @IsOptional()
    @IsString()
    @MaxLength(30)
    // "@" would let a matric number look like an email or an @username.
    @Matches(/^[^@]*$/, { message: 'matric_no must not contain "@"' })
    matric_no?: string | null;

    @Transform(emptyToNull)
    @IsOptional()
    @IsString()
    @MaxLength(20)
    phone?: string | null;
}

/** PATCH /admin/users/:id/role */
export class ChangeRoleDto {
    @IsIn(USER_ROLES)
    role!: UserRole;
}

export type Profile = Omit<User, 'password_hash'>;

export type UserSummary = Pick<
    Profile,
    'user_id' | 'username' | 'full_name' | 'email' | 'role' | 'is_admin'
>;

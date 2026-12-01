import { Transform } from 'class-transformer';
import { IsEmail } from 'class-validator';
import { toLowerTrimmed } from '../auth/auth.types';
import type { User } from '../../types';

/** POST /admin/admins - the account to give dashboard access to. */
export class AddAdminDto {
    @Transform(toLowerTrimmed)
    @IsEmail()
    email!: string;
}

export type AdminRow = Pick<User, 'user_id' | 'username' | 'full_name' | 'email'>;

export type AdminAccount = AdminRow & { is_super_admin: boolean };

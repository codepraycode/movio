import { DatabaseError } from 'pg';
import * as usersModel from './users.model';
import { ConflictError, UnauthorizedError } from '../../shared/errors';
import type { Profile, UpdateProfileDto } from './users.types';

// A valid token for an account that no longer exists (deleted, or the database
// was reset) is a dead session: 401 makes the app sign out.
const ACCOUNT_GONE = 'This account no longer exists';

export async function getProfile(userId: string): Promise<Profile> {
    const profile = await usersModel.findProfileById(userId);
    if (!profile) {
        throw new UnauthorizedError(ACCOUNT_GONE);
    }
    return profile;
}

export async function updateProfile(userId: string, changes: UpdateProfileDto): Promise<Profile> {
    try {
        const profile = await usersModel.updateProfile(userId, changes);
        if (!profile) {
            throw new UnauthorizedError(ACCOUNT_GONE);
        }
        return profile;
    } catch (err) {
        // matric_no is the only unique column this update can touch.
        // TODO: matric numbers are not verified, so someone could claim another
        // student's. Needs student verification (e.g. FUTA student email).
        if (err instanceof DatabaseError && err.code === '23505') {
            throw new ConflictError('That matric number is already on another account');
        }
        throw err;
    }
}

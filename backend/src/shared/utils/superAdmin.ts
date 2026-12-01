import { env } from '../../config/env.config';

/**
 * The super admin is whoever SUPER_ADMIN_EMAIL names. It is deliberately not a
 * database column: nothing stored (or edited by mistake) can create a second one.
 * Emails are stored lowercase, and env.config.ts lowercases this one.
 */
export function isSuperAdminEmail(email: string): boolean {
    return env.SUPER_ADMIN_EMAIL !== '' && email === env.SUPER_ADMIN_EMAIL;
}

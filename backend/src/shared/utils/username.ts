/**
 * What a NEW username may look like. Usernames are typed into the website's
 * top-up box next to emails and matric numbers, so they must not look like
 * either: no "@" or "/", and they start with a letter (never a phone number or a
 * numeric ID). Single "." or "_" only between letters and numbers.
 *
 * Input is lowercased before it is checked, which makes "Ada" and "ada" one name;
 * the UNIQUE constraint in db/schema.sql does the rest. The database check is
 * looser on purpose, so accounts made before this rule keep working.
 */
export const USERNAME_PATTERN = /^(?=.{3,30}$)[a-z][a-z0-9]*([._][a-z0-9]+)*$/;

export const USERNAME_RULE =
    '3-30 characters, starting with a letter, with single "." or "_" only between letters and numbers';

// Names someone could use to pose as the service at sign-up. The super admin is
// created by the server, not through sign-up, so it may still be "admin".
export const RESERVED_USERNAMES = [
    'admin',
    'administrator',
    'superadmin',
    'root',
    'system',
    'support',
    'help',
    'official',
    'movio',
    'taptrace',
    'futa',
    'sug',
    'transport',
];

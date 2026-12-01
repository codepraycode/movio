import { isUUID } from 'class-validator';
import { NotFoundError } from '../errors';

// An id from the URL that isn't a UUID can't match any row. Saying "not found" is
// better than letting Postgres reject it, which would surface as a 500.
export function assertUuid(id: string, what: string): void {
    if (!isUUID(id)) {
        throw new NotFoundError(`${what} not found`);
    }
}

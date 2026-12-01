import { AppError } from './AppError';

export class TooManyRequestsError extends AppError {
    constructor(message = 'Too many requests') {
        super(429, message);
        this.name = 'TooManyRequestsError';
    }
}

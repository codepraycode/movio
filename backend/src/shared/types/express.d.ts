export interface JwtTokenPayload {
    user_id: string;
    role: string;
    is_admin: boolean;
    iat?: number;
    exp?: number;
}

declare global {
    namespace Express {
        interface Request {
            user?: JwtTokenPayload;
        }
    }
}

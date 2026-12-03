import { IsLatitude, IsLongitude, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class BoardingDto {
    @IsString()
    @IsNotEmpty()
    uid!: string; // NFC UID read from the card/phone by the reader

    @IsString()
    @IsNotEmpty()
    trip_id!: string; // the active trip the TapTrace device is currently attached to

    @IsOptional()
    @IsLatitude()
    latitude?: number;

    @IsOptional()
    @IsLongitude()
    longitude?: number;
}

/**
 * One row of a student's own trip history (GET /boarding/my-trips, MOB-7's
 * "My trips" screen): each boarding event with the trip's vehicle, driver and
 * route so the student can account for every credit spent.
 */
export interface StudentTripRow {
    event_id: string;
    trip_id: string;
    boarded_at: Date;
    alighted_at: Date | null;
    trip_status: string;
    plate_number: string;
    vehicle_type: string;
    route_name: string | null;
    driver_name: string;
}

export interface BoardingResult {
    success: boolean;
    /**
     * A trip is a bucket of riders: one boarding per account per trip.
     * - tap_in: first tap of this account on this trip; one credit deducted.
     * - already_boarded: the account is already on this trip (same card again, or its
     *   other card/phone); nothing charged, nothing recorded.
     * There is no tap-out: the reader reports taps, it doesn't track who got off.
     */
    action?: 'tap_in' | 'already_boarded';
    reason?: 'unrecognized_or_inactive_card' | 'insufficient_credits';
    student_name?: string;
    /** Who the credential belongs to (absent when the card is unknown): for the push. */
    user_id?: string;
    credential_type?: 'mifare_card' | 'hce_phone';
    /** Credits left after this tap (absent when the account has no wallet). */
    balance_credits?: number;
    event_id?: string;
    boarded_at?: Date;
}

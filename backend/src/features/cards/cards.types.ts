import { IsNotEmpty, IsString, Matches } from 'class-validator';
import { ID_PATTERN } from '../taptrace/devices.types';

/** How long a reading session lasts, and how many separate taps confirm a card. */
export const ENROL_MINUTES = 5;
export const CONFIRM_TAPS = 3;

// The same shape the bridge accepts from a reader (uppercase hex, no separators).
export const UID_PATTERN = /^[0-9A-F]{8,20}$/;

export class StartEnrolDto {
    @Matches(ID_PATTERN, { message: 'device_id must be a TapTrace unit id' })
    device_id!: string;
}

export class LinkCardDto {
    @IsString()
    @IsNotEmpty()
    @Matches(UID_PATTERN, { message: 'uid must be 8-20 uppercase hex characters, e.g. C137606A' })
    uid!: string;

    @Matches(ID_PATTERN, { message: 'user_id must be an account id' })
    user_id!: string;

    @Matches(ID_PATTERN, { message: 'session_id must be a reading session id' })
    session_id!: string;
}

export interface EnrolSessionRow {
    session_id: string;
    device_id: string;
    device_code: string;
    started_at: Date;
    expires_at: Date;
    ended_at: Date | null;
}

/** A card seen in a session: how many separate taps, and who owns it already (if anyone). */
export interface EnrolTap {
    uid: string;
    count: number;
    last_at: Date;
    linked_to: string | null; // username of the account that has this card linked
}

export interface EnrolSessionView extends EnrolSessionRow {
    taps: EnrolTap[];
    confirm_taps: number;
}

export interface CardRow {
    credential_id: string;
    nfc_uid: string;
    credential_type: string;
    registered_at: Date; // when it was linked
    user_id: string;
    username: string;
    full_name: string | null;
    linked_by_username: string | null;
}

export type EnrolEndReason = 'stopped' | 'expired' | 'trip_started';

import { Transform } from 'class-transformer';
import { IsEmail, IsInt, IsNotEmpty, IsPositive, IsString, MaxLength } from 'class-validator';
import { toLowerTrimmed } from '../auth/auth.types';

export class TopupCashDto {
    @IsString()
    @IsNotEmpty()
    user_id!: string; // the student's user_id - not matric_no, since not every user has one

    @IsInt()
    @IsPositive()
    amount!: number; // credits to add, must be a positive whole number
}

export interface TopupCashResult {
    wallet_id: string;
    user_id: string;
    balance_credits: number;
    transaction_id: string;
    amount: number;
    created_at: Date;
}

/**
 * Website Transit Credit top-up (no login). The visitor identifies the account
 * by username, matric number or email — whichever they type — and pays via Paystack.
 */
export class InitiateAppTopupDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    identifier!: string; // username ("@" optional), matric_no or email

    @IsInt()
    @IsPositive()
    amount_naira!: number;

    // Whoever is paying: Paystack sends the receipt here, and its checkout can
    // read it back. Never the account's email. Not stored by us.
    @Transform(toLowerTrimmed)
    @IsEmail({}, { message: 'Enter a valid email for your receipt' })
    payer_email!: string;
}

export class VerifyAppTopupDto {
    @IsString()
    @IsNotEmpty()
    reference!: string;
}

export interface InitiateAppTopupResult {
    access_code: string;
    reference: string;
    account_name: string; // shown back for confirmation — nothing else about the account is leaked
    credits: number; // how many Transit Credits this amount buys
    amount_naira: number; // what will be charged: whole credits only
}

export interface VerifyAppTopupResult {
    credits_added: number;
    balance_credits: number;
    account_name: string;
}

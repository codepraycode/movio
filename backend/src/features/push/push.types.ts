import { IsString, Length } from 'class-validator';

/** POST / DELETE /api/v1/users/me/push-token */
export class PushTokenDto {
    @IsString()
    @Length(20, 4096) // FCM tokens are ~150-200 characters; the bounds only stop garbage
    token!: string;
}

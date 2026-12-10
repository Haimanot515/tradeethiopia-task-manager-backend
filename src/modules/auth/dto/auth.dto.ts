import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsMongoId,
  IsNotEmpty,
  IsNumberString,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).+$/;
const PASSWORD_MESSAGE = 'password must contain at least one letter and one number';

export class RegisterDto {
  @ApiProperty({ description: 'Display name of the user', example: 'Abebe Kebede', maxLength: 80 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @ApiProperty({ description: 'Email address (must be unique)', example: 'abebe@example.com' })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({
    description: 'Password with at least one letter and one number',
    example: 'StrongPass123',
    minLength: 8,
    maxLength: 128,
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password: string;
}

export class LoginDto {
  @ApiProperty({ description: 'Registered email address', example: 'abebe@example.com' })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ description: 'Account password', example: 'StrongPass123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password: string;
}

export class VerifyOtpDto {
  @ApiProperty({
    description: 'Verification ID returned by the login step',
    example: '665f1c2e8b3a4d0012a1b2c3',
  })
  @IsMongoId()
  verificationId: string;

  @ApiProperty({ description: '6-digit code sent by email', example: '123456' })
  @IsNumberString()
  @Length(6, 6)
  otp: string;
}

export class ResendOtpDto {
  @ApiProperty({
    description: 'Verification ID of the code to resend',
    example: '665f1c2e8b3a4d0012a1b2c3',
  })
  @IsMongoId()
  verificationId: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ description: 'Email of the account to reset', example: 'abebe@example.com' })
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({
    description: 'Verification ID returned by forgot-password',
    example: '665f1c2e8b3a4d0012a1b2c3',
  })
  @IsMongoId()
  verificationId: string;

  @ApiProperty({ description: '6-digit reset code sent by email', example: '123456' })
  @IsNumberString()
  @Length(6, 6)
  otp: string;

  @ApiProperty({
    description: 'New password with at least one letter and one number',
    example: 'NewStrongPass456',
    minLength: 8,
    maxLength: 128,
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  newPassword: string;
}

export class RefreshTokenDto {
  @ApiProperty({ description: 'Refresh token issued at login', example: 'q1w2e3r4...' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  refreshToken: string;
}

export class ChangePasswordDto {
  @ApiProperty({ description: 'Current account password', example: 'StrongPass123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  currentPassword: string;
}

export class ConfirmChangePasswordDto extends ResetPasswordDto {}

import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';

import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AuthService } from '../auth.service';
import type { RequestMeta } from '../auth.service';
import {
  ChangePasswordDto,
  ConfirmChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResendOtpDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from '../dto/auth.dto';

// Stricter than the global limit (30/min). ttl is in milliseconds.
const STRICT = { default: { limit: 5, ttl: 60_000 } }; // credential checks
const VERIFY = { default: { limit: 10, ttl: 60_000 } }; // OTP checks (attempts are also capped per code)
const EMAILS = { default: { limit: 3, ttl: 60_000 } }; // anything that sends an email

const metaOf = (req: Request): RequestMeta => ({
  ipAddress: req.ip ?? null,
  userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
});

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Throttle(STRICT)
  @Post('register')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Register step 1: create the account and email a verification code (duplicate verified emails are rejected)',
  })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Throttle(VERIFY)
  @Post('register/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Register step 2: confirm the emailed code. The account is unusable until this succeeds' })
  verifyRegistration(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyRegistration(dto);
  }

  @Throttle(EMAILS)
  @Post('register/resend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resend the registration verification code (subject to a cooldown)' })
  resendRegistration(@Body() dto: ResendOtpDto) {
    return this.auth.resendRegistrationOtp(dto.verificationId);
  }

  @Throttle(STRICT)
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Login step 1: check credentials and email a one-time code' })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Throttle(VERIFY)
  @Post('login/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Login step 2: verify the OTP and receive access and refresh tokens' })
  verifyLogin(@Body() dto: VerifyOtpDto, @Req() req: Request) {
    return this.auth.verifyLogin(dto, metaOf(req));
  }

  @Throttle(EMAILS)
  @Post('login/resend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resend the login OTP (subject to a cooldown)' })
  resendLogin(@Body() dto: ResendOtpDto) {
    return this.auth.resendLoginOtp(dto.verificationId);
  }

  @Throttle(EMAILS)
  @Post('forgot-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request a password reset code by email' })
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto);
  }

  @Throttle(EMAILS)
  @Post('forgot-password/resend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resend the password reset OTP (subject to a cooldown)' })
  resendReset(@Body() dto: ResendOtpDto) {
    return this.auth.resendResetOtp(dto.verificationId);
  }

  @Throttle(STRICT)
  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Verify the reset OTP and set a new password' })
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @Throttle(STRICT)
  @Post('change-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change password step 1: check the current password and email a one-time code' })
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @Throttle(EMAILS)
  @Post('change-password/resend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resend the password change OTP (subject to a cooldown)' })
  resendChange(@CurrentUser() user: AuthUser, @Body() dto: ResendOtpDto) {
    return this.auth.resendChangePasswordOtp(user.id, dto.verificationId);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @Throttle(VERIFY)
  @Post('change-password/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change password step 2: verify the OTP and set the new password' })
  confirmChange(@CurrentUser() user: AuthUser, @Body() dto: ConfirmChangePasswordDto) {
    return this.auth.confirmChangePassword(user.id, user.sessionId, dto);
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the refresh token and get a new access token' })
  refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    return this.auth.refresh(dto.refreshToken, metaOf(req));
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Log out of the current session' })
  logout(@CurrentUser() user: AuthUser) {
    return this.auth.logout(user.id, user.sessionId);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @Post('logout-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Log out of every device' })
  logoutAll(@CurrentUser() user: AuthUser) {
    return this.auth.logoutAll(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @Get('me')
  @ApiOperation({ summary: 'Get the current authenticated user' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}

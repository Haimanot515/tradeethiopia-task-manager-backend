import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomInt } from 'crypto';
import { Model, Types, isValidObjectId } from 'mongoose';

import { AuditEvent } from '../../common/enums/shared/audit-events.enum';
import { emitAudit } from '../misc/audit-log/events/audit.events';
import { NotificationEvent } from '../../common/enums/shared/notification-events.enum';
import { OtpPurpose } from '../../common/enums/shared/otp-purpose.enum';
import { Otp, OtpDocument } from '../../database/schemas/otp.schema';
import { Session, SessionDocument } from '../../database/schemas/session.schema';
import { User, UserDocument } from '../../database/schemas/user.schema';
import { SmtpMailService } from '../../infrastructure/email/smtp-mail.service';
import {
  ChangePasswordDto,
  ConfirmChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from './dto/auth.dto';

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

const OTP_HOURLY_CAP = 5;
// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Session.name) private readonly sessionModel: Model<SessionDocument>,
    @InjectModel(Otp.name) private readonly otpModel: Model<OtpDocument>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: SmtpMailService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // ---------- config helpers ----------

  private num(key: string, fallback: number): number {
    const raw = this.config.get<string>(key);
    const n = Number(raw);
    return raw !== undefined && raw !== '' && Number.isFinite(n) ? n : fallback;
  }

  private get otpTtlSeconds() {
    return this.num('OTP_TTL_SECONDS', 300);
  }
  private get otpMaxAttempts() {
    return this.num('OTP_MAX_ATTEMPTS', 5);
  }
  private get otpResendCooldown() {
    return this.num('OTP_RESEND_COOLDOWN_SECONDS', 60);
  }
  private get refreshTtlDays() {
    return this.num('REFRESH_TOKEN_TTL_DAYS', 7);
  }
  private get accessTtlSeconds() {
    return this.num('JWT_ACCESS_TTL_SECONDS', 900);
  }
  private get bcryptRounds() {
    return this.num('BCRYPT_ROUNDS', 10);
  }

  // ---------- small helpers ----------

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private publicUser(user: UserDocument) {
    return {
      id: user.id as string,
      name: user.name,
      email: user.email,
      emailVerified: !!user.emailVerifiedAt,
    };
  }

  private otpResponse(verificationId: string) {
    return {
      verificationId,
      expiresInSeconds: this.otpTtlSeconds,
      resendCooldownSeconds: this.otpResendCooldown,
    };
  }

  // ---------- registration ----------

  async register(dto: RegisterDto) {
    const email = this.normalizeEmail(dto.email);

    const existing = await this.userModel.findOne({ email });
    if (existing?.emailVerifiedAt) {
      emitAudit(this.events, { action: AuditEvent.AUTH_REGISTER_REJECTED, userId: existing.id, entity: 'User', entityId: existing.id, outcome: 'FAILURE', severity: 'WARNING', metadata: { reason: 'email_already_registered' } });
      throw new ConflictException('email_already_registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.bcryptRounds);
    let user: UserDocument;

    if (existing) {
      // An earlier attempt was never verified, so the account holds no data. Whoever can read
      // the inbox may claim it; this also stops someone squatting another person's email.
      existing.name = dto.name.trim();
      existing.passwordHash = passwordHash;
      await existing.save();
      user = existing;
    } else {
      try {
        user = await this.userModel.create({ name: dto.name.trim(), email, passwordHash });
      } catch (err: any) {
        if (err?.code === 11000) throw new ConflictException('email_already_registered');
        throw err;
      }
      emitAudit(this.events, { action: AuditEvent.AUTH_REGISTERED, userId: user.id, entity: 'User', entityId: user.id });
    }

    // The account cannot be used until this code is confirmed.
    const issued = await this.issueOtp(user, OtpPurpose.EMAIL_VERIFICATION);
    return { ...issued, email: user.email };
  }

  async verifyRegistration(dto: VerifyOtpDto) {
    const userId = await this.consumeOtp(dto.verificationId, dto.otp, OtpPurpose.EMAIL_VERIFICATION);

    const user = await this.userModel.findByIdAndUpdate(userId, { emailVerifiedAt: new Date() }, { new: true });
    if (!user) throw new BadRequestException('invalid_verification');

    emitAudit(this.events, { action: AuditEvent.AUTH_EMAIL_VERIFIED, userId: user.id, entity: 'User', entityId: user.id });
    return { message: 'email_verified', user: this.publicUser(user) };
  }

  resendRegistrationOtp(verificationId: string) {
    return this.resendOtp(verificationId, OtpPurpose.EMAIL_VERIFICATION);
  }

  // ---------- login (password step, then OTP step) ----------

  async login(dto: LoginDto) {
    const email = this.normalizeEmail(dto.email);
    const user = await this.userModel.findOne({ email }).select('+passwordHash');

    const passwordOk = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);

    if (!user || !passwordOk) {
      emitAudit(this.events, { action: AuditEvent.AUTH_LOGIN_FAILED, userId: user?.id ?? null, entity: 'User', entityId: user?.id ?? null, outcome: 'FAILURE', severity: 'WARNING', metadata: { email } });
      throw new UnauthorizedException('invalid_credentials');
    }

    if (!user.emailVerifiedAt) {
      // Right password but the email was never confirmed: send a fresh verification code instead.
      const pending = await this.issueOtp(user, OtpPurpose.EMAIL_VERIFICATION);
      emitAudit(this.events, { action: AuditEvent.AUTH_LOGIN_BLOCKED, userId: user.id, entity: 'User', entityId: user.id, outcome: 'FAILURE', severity: 'WARNING', metadata: { reason: 'email_not_verified' } });
      throw new ForbiddenException({ message: 'email_not_verified', ...pending, email: user.email });
    }

    const issued = await this.issueOtp(user, OtpPurpose.LOGIN);
    emitAudit(this.events, { action: AuditEvent.AUTH_LOGIN_REQUESTED, userId: user.id, entity: 'User', entityId: user.id });
    return issued;
  }

  async verifyLogin(dto: VerifyOtpDto, meta: RequestMeta) {
    const userId = await this.consumeOtp(dto.verificationId, dto.otp, OtpPurpose.LOGIN);

    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('invalid_credentials');

    const tokens = await this.issueTokens(user._id, meta);
    emitAudit(this.events, { action: AuditEvent.AUTH_LOGIN_VERIFIED, userId: user.id, entity: 'User', entityId: user.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent });
    return { ...tokens, user: this.publicUser(user) };
  }

  resendLoginOtp(verificationId: string) {
    return this.resendOtp(verificationId, OtpPurpose.LOGIN);
  }

  // ---------- forgot / reset password ----------

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = this.normalizeEmail(dto.email);
    const user = await this.userModel.findOne({ email });

    if (!user) {
      // Same shape as the real response, so the endpoint doesn't reveal which emails exist.
      return this.otpResponse(new Types.ObjectId().toString());
    }

    const issued = await this.issueOtp(user, OtpPurpose.PASSWORD_RESET);
    emitAudit(this.events, { action: AuditEvent.AUTH_PASSWORD_RESET_REQUESTED, userId: user.id, entity: 'User', entityId: user.id });
    return issued;
  }

  resendResetOtp(verificationId: string) {
    return this.resendOtp(verificationId, OtpPurpose.PASSWORD_RESET);
  }

  async resetPassword(dto: ResetPasswordDto) {
    const userId = await this.consumeOtp(dto.verificationId, dto.otp, OtpPurpose.PASSWORD_RESET);

    const passwordHash = await bcrypt.hash(dto.newPassword, this.bcryptRounds);
    await this.userModel.updateOne({ _id: userId }, { passwordHash });
    // The reset code went to the inbox, so completing it also proves the email is real.
    await this.userModel.updateOne({ _id: userId, emailVerifiedAt: null }, { emailVerifiedAt: new Date() });

    // A password reset signs the user out everywhere.
    await this.sessionModel.deleteMany({ userId });

    emitAudit(this.events, { action: AuditEvent.AUTH_PASSWORD_RESET_COMPLETED, userId: userId.toString(), entity: 'User', entityId: userId.toString() });
    this.events?.emit(NotificationEvent.PASSWORD_CHANGED, { userId: userId.toString() });
    return { message: 'password_reset_successful' };
  }

  // ---------- change password (signed in) ----------

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.userModel.findById(userId).select('+passwordHash');
    if (!user) throw new UnauthorizedException('session_expired_or_invalid');

    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      emitAudit(this.events, { action: AuditEvent.AUTH_PASSWORD_CHANGE_FAILED, userId: user.id, entity: 'User', entityId: user.id, outcome: 'FAILURE', severity: 'WARNING' });
      throw new BadRequestException('invalid_current_password');
    }

    const issued = await this.issueOtp(user, OtpPurpose.PASSWORD_CHANGE);
    emitAudit(this.events, { action: AuditEvent.AUTH_PASSWORD_CHANGE_REQUESTED, userId: user.id, entity: 'User', entityId: user.id });
    return issued;
  }

  async resendChangePasswordOtp(userId: string, verificationId: string) {
    await this.assertOwnOtp(userId, verificationId);
    return this.resendOtp(verificationId, OtpPurpose.PASSWORD_CHANGE);
  }

  async confirmChangePassword(userId: string, sessionId: string, dto: ConfirmChangePasswordDto) {
    await this.assertOwnOtp(userId, dto.verificationId);

    const user = await this.userModel.findById(userId).select('+passwordHash');
    if (!user) throw new UnauthorizedException('session_expired_or_invalid');

    // Checked before the code is consumed, so the user can retry with another password.
    if (await bcrypt.compare(dto.newPassword, user.passwordHash)) {
      throw new BadRequestException('new_password_must_differ');
    }

    await this.consumeOtp(dto.verificationId, dto.otp, OtpPurpose.PASSWORD_CHANGE);

    const passwordHash = await bcrypt.hash(dto.newPassword, this.bcryptRounds);
    await this.userModel.updateOne({ _id: user._id }, { passwordHash });

    // Every other device is signed out and pending codes are retired; this session stays.
    await this.sessionModel.deleteMany({ userId: user._id, _id: { $ne: new Types.ObjectId(sessionId) } });
    await this.otpModel.updateMany({ userId: user._id, usedAt: null }, { usedAt: new Date() });

    emitAudit(this.events, { action: AuditEvent.AUTH_PASSWORD_CHANGED, userId: user.id, entity: 'User', entityId: user.id });
    this.events?.emit(NotificationEvent.PASSWORD_CHANGED, { userId: user.id });
    return { message: 'password_changed' };
  }

  // ---------- refresh / logout / me ----------

  async refresh(refreshToken: string, meta: RequestMeta) {
    const session = await this.sessionModel.findOne({
      refreshTokenHash: this.hashToken(refreshToken),
    });

    if (!session) throw new UnauthorizedException('session_expired_or_invalid');

    if (session.revokedAt) {
      // A rotated token was presented again: assume it was stolen and end every session.
      const wiped = await this.sessionModel.deleteMany({ userId: session.userId });
      emitAudit(this.events, { action: AuditEvent.AUTH_REFRESH_REUSE_DETECTED, userId: session.userId.toString(), entity: 'User', entityId: session.userId.toString(), outcome: 'FAILURE', severity: 'CRITICAL', metadata: { sessionsRemoved: wiped.deletedCount }, ipAddress: meta.ipAddress, userAgent: meta.userAgent });
      throw new UnauthorizedException('session_expired_or_invalid');
    }

    if (session.expiresAt <= new Date()) {
      throw new UnauthorizedException('session_expired_or_invalid');
    }

    // Atomic rotation: only one concurrent request can retire this token.
    const rotated = await this.sessionModel.findOneAndUpdate(
      { _id: session._id, revokedAt: null },
      { revokedAt: new Date() },
    );
    if (!rotated) throw new UnauthorizedException('session_expired_or_invalid');

    if (!(await this.userModel.exists({ _id: session.userId }))) {
      throw new UnauthorizedException('session_expired_or_invalid');
    }

    const tokens = await this.issueTokens(session.userId, meta);
    emitAudit(this.events, { action: AuditEvent.AUTH_TOKEN_REFRESHED, userId: session.userId.toString(), entity: 'User', entityId: session.userId.toString(), ipAddress: meta.ipAddress, userAgent: meta.userAgent });
    return tokens;
  }

  async logout(userId: string, sessionId: string) {
    await this.sessionModel.deleteOne({
      _id: new Types.ObjectId(sessionId),
      userId: new Types.ObjectId(userId),
    });
    emitAudit(this.events, { action: AuditEvent.AUTH_LOGOUT, userId: userId, entity: 'User', entityId: userId });
    return { message: 'logged_out' };
  }

  async logoutAll(userId: string) {
    await this.sessionModel.deleteMany({ userId: new Types.ObjectId(userId) });
    emitAudit(this.events, { action: AuditEvent.AUTH_LOGOUT_ALL, userId: userId, entity: 'User', entityId: userId });
    return { message: 'logged_out_everywhere' };
  }

  async me(userId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('session_expired_or_invalid');
    return this.publicUser(user);
  }

  // ---------- OTP internals ----------

  private async issueOtp(user: UserDocument, purpose: OtpPurpose) {
    const now = new Date();

    const lastHour = await this.otpModel.countDocuments({
      userId: user._id,
      purpose,
      createdAt: { $gt: new Date(now.getTime() - 60 * 60 * 1000) },
    });
    if (lastHour >= OTP_HOURLY_CAP) {
      throw new HttpException('too_many_otp_requests', HttpStatus.TOO_MANY_REQUESTS);
    }

    // Only the newest code works: retire any earlier unused ones.
    await this.otpModel.updateMany({ userId: user._id, purpose, usedAt: null }, { usedAt: now });

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const otp = await this.otpModel.create({
      userId: user._id,
      purpose,
      otpHash: await bcrypt.hash(code, this.bcryptRounds),
      expiresAt: new Date(now.getTime() + this.otpTtlSeconds * 1000),
    });

    try {
      await this.mail.sendOtp(user.email, user.name, code, purpose, Math.round(this.otpTtlSeconds / 60));
    } catch (err) {
      this.logger.error(`Failed to send OTP email: ${(err as Error).message}`);
      await this.otpModel.deleteOne({ _id: otp._id });
      throw new ServiceUnavailableException('email_delivery_failed');
    }

    return this.otpResponse(otp.id);
  }

  private async resendOtp(verificationId: string, purpose: OtpPurpose) {
    const invalid = () => new BadRequestException('invalid_verification');

    if (!isValidObjectId(verificationId)) throw invalid();

    const old = await this.otpModel.findById(verificationId);
    if (!old || old.purpose !== purpose || old.usedAt) throw invalid();

    const waitMs = old.createdAt.getTime() + this.otpResendCooldown * 1000 - Date.now();
    if (waitMs > 0) {
      throw new HttpException(
        { message: 'resend_too_soon', retryAfterSeconds: Math.ceil(waitMs / 1000) },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.userModel.findById(old.userId);
    if (!user) throw invalid();

    const issued = await this.issueOtp(user, purpose);
    emitAudit(this.events, { action: AuditEvent.AUTH_OTP_RESENT, userId: user.id, entity: 'User', entityId: user.id });
    return issued;
  }

  private async assertOwnOtp(userId: string, verificationId: string) {
    const owned =
      isValidObjectId(verificationId) &&
      (await this.otpModel.exists({ _id: verificationId, userId: new Types.ObjectId(userId) }));
    if (!owned) throw new BadRequestException('invalid_verification');
  }

  /** Verifies the code and burns it. Returns the owning user's id. */
  private async consumeOtp(
    verificationId: string,
    code: string,
    purpose: OtpPurpose,
  ): Promise<Types.ObjectId> {
    const maxAttempts = this.otpMaxAttempts;

    // Every rejected code is written to the audit log with the reason.
    const failed = (userId: Types.ObjectId | null, reason: string, extra: Record<string, unknown> = {}) =>
      emitAudit(this.events, {
        action: AuditEvent.AUTH_OTP_FAILED,
        userId: userId ? userId.toString() : null,
        entity: 'User',
        entityId: userId ? userId.toString() : null,
        outcome: 'FAILURE',
        severity: 'WARNING',
        metadata: { purpose, reason, ...extra },
      });
    const invalid = (userId: Types.ObjectId | null = null, reason = 'expired_or_used') => {
      failed(userId, reason);
      return new BadRequestException('invalid_or_expired_otp');
    };

    if (!isValidObjectId(verificationId)) throw invalid(null, 'unknown_verification');

    const record = await this.otpModel.findById(verificationId);
    if (!record || record.purpose !== purpose || record.usedAt || record.expiresAt <= new Date()) {
      throw invalid(record && record.purpose === purpose ? record.userId : null);
    }

    if (record.attempts >= maxAttempts) {
      await this.otpModel.updateOne({ _id: record._id }, { usedAt: new Date() });
      emitAudit(this.events, { action: AuditEvent.AUTH_OTP_LOCKED, userId: record.userId.toString(), entity: 'User', entityId: record.userId.toString(), outcome: 'FAILURE', severity: 'CRITICAL', metadata: { purpose } });
      throw new BadRequestException('too_many_otp_attempts');
    }

    if (!(await bcrypt.compare(code, record.otpHash))) {
      const updated = await this.otpModel.findByIdAndUpdate(
        record._id,
        { $inc: { attempts: 1 } },
        { new: true },
      );
      const remaining = Math.max(0, maxAttempts - (updated?.attempts ?? maxAttempts));

      failed(record.userId, 'wrong_code', { attemptsRemaining: remaining });

      if (remaining === 0) {
        await this.otpModel.updateOne({ _id: record._id }, { usedAt: new Date() });
        emitAudit(this.events, { action: AuditEvent.AUTH_OTP_LOCKED, userId: record.userId.toString(), entity: 'User', entityId: record.userId.toString(), outcome: 'FAILURE', severity: 'CRITICAL', metadata: { purpose } });
      }
      throw new BadRequestException({ message: 'invalid_otp', attemptsRemaining: remaining });
    }

    // Single use: only one request can flip usedAt from null.
    const claimed = await this.otpModel.findOneAndUpdate(
      {
        _id: record._id,
        usedAt: null,
        expiresAt: { $gt: new Date() },
        attempts: { $lt: maxAttempts },
      },
      { usedAt: new Date() },
      { new: true },
    );
    if (!claimed) throw invalid(record.userId);

    return record.userId;
  }

  // ---------- tokens ----------

  private async issueTokens(userId: Types.ObjectId, meta: RequestMeta) {
    const refreshToken = randomBytes(48).toString('base64url');

    const session = await this.sessionModel.create({
      userId,
      refreshTokenHash: this.hashToken(refreshToken),
      expiresAt: new Date(Date.now() + this.refreshTtlDays * 24 * 60 * 60 * 1000),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent ? meta.userAgent.slice(0, 255) : null,
      lastActiveAt: new Date(),
    });

    const accessToken = await this.jwt.signAsync({ sub: userId.toString(), sid: session.id });

    return { accessToken, refreshToken, expiresIn: this.accessTtlSeconds };
  }
}

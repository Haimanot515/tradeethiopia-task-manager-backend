import * as bcrypt from 'bcrypt';

import { OtpPurpose } from '../../../common/enums/shared/otp-purpose.enum';
import { AuthService } from '../auth.service';

const OTP_ID = '65f000000000000000000002';

function build() {
  const userModel = {
    exists: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    updateOne: jest.fn(),
  };
  const otpModel = {
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateOne: jest.fn(),
    updateMany: jest.fn(),
    countDocuments: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockResolvedValue({ id: OTP_ID, _id: OTP_ID }),
    deleteOne: jest.fn(),
  };
  const mail = { sendOtp: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn((key: string) => (key === 'BCRYPT_ROUNDS' ? '4' : undefined)) };
  const service = new AuthService(
    userModel as any,
    {} as any,
    otpModel as any,
    {} as any,
    config as any,
    mail as any,
  );
  return { service, userModel, otpModel, mail };
}

const otpRecord = async (extra: Record<string, unknown> = {}) => ({
  _id: OTP_ID,
  userId: 'u1',
  purpose: OtpPurpose.LOGIN,
  usedAt: null,
  attempts: 0,
  expiresAt: new Date(Date.now() + 60_000),
  otpHash: await bcrypt.hash('123456', 4),
  ...extra,
});

describe('AuthService', () => {
  describe('registration', () => {
    it('rejects a duplicate email that is already verified', async () => {
      const { service, userModel } = build();
      userModel.findOne.mockResolvedValue({ _id: 'u1', emailVerifiedAt: new Date() });

      await expect(
        service.register({ name: 'Abel', email: 'abel@example.com', password: 'Passw0rd!' }),
      ).rejects.toThrow('email_already_registered');
      expect(userModel.create).not.toHaveBeenCalled();
    });

    it('stores a password hash, never the password, and sends a verification code', async () => {
      const { service, userModel, mail } = build();
      userModel.findOne.mockResolvedValue(null);
      userModel.create.mockResolvedValue({ _id: 'u1', id: 'u1', name: 'Abel', email: 'abel@example.com' });

      const res = await service.register({ name: 'Abel', email: 'Abel@Example.com', password: 'Passw0rd!' });

      const saved = userModel.create.mock.calls[0][0];
      expect(saved.email).toBe('abel@example.com');
      expect(await bcrypt.compare('Passw0rd!', saved.passwordHash)).toBe(true);
      expect(mail.sendOtp).toHaveBeenCalledWith(
        'abel@example.com',
        'Abel',
        expect.stringMatching(/^\d{6}$/),
        OtpPurpose.EMAIL_VERIFICATION,
        expect.any(Number),
      );
      expect(res).toMatchObject({ verificationId: OTP_ID, email: 'abel@example.com' });
    });

    it('lets the inbox owner reclaim an email whose earlier registration was never verified', async () => {
      const { service, userModel, mail } = build();
      const stale: any = {
        _id: 'u1',
        id: 'u1',
        name: 'Squatter',
        email: 'abel@example.com',
        emailVerifiedAt: null,
        save: jest.fn().mockResolvedValue(undefined),
      };
      userModel.findOne.mockResolvedValue(stale);

      await service.register({ name: 'Abel', email: 'abel@example.com', password: 'Passw0rd!' });

      expect(userModel.create).not.toHaveBeenCalled();
      expect(stale.name).toBe('Abel');
      expect(await bcrypt.compare('Passw0rd!', stale.passwordHash)).toBe(true);
      expect(stale.save).toHaveBeenCalled();
      expect(mail.sendOtp).toHaveBeenCalled();
    });

    it('marks the email verified when the correct code is entered', async () => {
      const { service, otpModel, userModel } = build();
      otpModel.findById.mockResolvedValue(await otpRecord({ purpose: OtpPurpose.EMAIL_VERIFICATION }));
      otpModel.findOneAndUpdate.mockResolvedValue({ _id: OTP_ID });
      userModel.findByIdAndUpdate.mockResolvedValue({
        id: 'u1',
        name: 'Abel',
        email: 'abel@example.com',
        emailVerifiedAt: new Date(),
      });

      const res = await service.verifyRegistration({ verificationId: OTP_ID, otp: '123456' });

      expect(res.message).toBe('email_verified');
      expect(res.user.emailVerified).toBe(true);
      expect(userModel.findByIdAndUpdate.mock.calls[0][1].emailVerifiedAt).toBeInstanceOf(Date);
    });

    it('does not verify the email with a wrong code', async () => {
      const { service, otpModel, userModel } = build();
      otpModel.findById.mockResolvedValue(await otpRecord({ purpose: OtpPurpose.EMAIL_VERIFICATION }));
      otpModel.findByIdAndUpdate.mockResolvedValue({ attempts: 1 });

      await expect(service.verifyRegistration({ verificationId: OTP_ID, otp: '000000' })).rejects.toThrow(
        'invalid_otp',
      );
      expect(userModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('does not accept a login code as a registration code', async () => {
      const { service, otpModel } = build();
      otpModel.findById.mockResolvedValue(await otpRecord({ purpose: OtpPurpose.LOGIN }));

      await expect(service.verifyRegistration({ verificationId: OTP_ID, otp: '123456' })).rejects.toThrow(
        'invalid_or_expired_otp',
      );
    });
  });

  describe('login', () => {
    it('rejects a login for an unknown email', async () => {
      const { service, userModel } = build();
      userModel.findOne.mockReturnValue({ select: () => Promise.resolve(null) });

      await expect(service.login({ email: 'no@example.com', password: 'x' })).rejects.toThrow(
        'invalid_credentials',
      );
    });

    it('blocks an unverified account and sends a verification code instead of a login code', async () => {
      const { service, userModel, mail } = build();
      userModel.findOne.mockReturnValue({
        select: () =>
          Promise.resolve({
            _id: 'u1',
            id: 'u1',
            name: 'Abel',
            email: 'abel@example.com',
            emailVerifiedAt: null,
            passwordHash: bcrypt.hashSync('Passw0rd!', 4),
          }),
      });

      await expect(service.login({ email: 'abel@example.com', password: 'Passw0rd!' })).rejects.toMatchObject({
        status: 403,
        response: expect.objectContaining({ message: 'email_not_verified', verificationId: OTP_ID }),
      });
      expect(mail.sendOtp.mock.calls[0][3]).toBe(OtpPurpose.EMAIL_VERIFICATION);
    });

    it('sends a login code once the email is verified', async () => {
      const { service, userModel, mail } = build();
      userModel.findOne.mockReturnValue({
        select: () =>
          Promise.resolve({
            _id: 'u1',
            id: 'u1',
            name: 'Abel',
            email: 'abel@example.com',
            emailVerifiedAt: new Date(),
            passwordHash: bcrypt.hashSync('Passw0rd!', 4),
          }),
      });

      const res = await service.login({ email: 'abel@example.com', password: 'Passw0rd!' });

      expect(res.verificationId).toBe(OTP_ID);
      expect(mail.sendOtp.mock.calls[0][3]).toBe(OtpPurpose.LOGIN);
    });
  });

  describe('otp rules', () => {
    it('counts a wrong OTP as an attempt', async () => {
      const { service, otpModel } = build();
      otpModel.findById.mockResolvedValue(await otpRecord());
      otpModel.findByIdAndUpdate.mockResolvedValue({ attempts: 1 });

      await expect(
        service.verifyLogin({ verificationId: OTP_ID, otp: '000000' }, {} as any),
      ).rejects.toThrow('invalid_otp');
      expect(otpModel.findByIdAndUpdate).toHaveBeenCalled();
    });

    it('rejects an expired OTP', async () => {
      const { service, otpModel } = build();
      otpModel.findById.mockResolvedValue(await otpRecord({ expiresAt: new Date(Date.now() - 1000) }));

      await expect(
        service.verifyLogin({ verificationId: OTP_ID, otp: '123456' }, {} as any),
      ).rejects.toThrow('invalid_or_expired_otp');
    });
  });
});

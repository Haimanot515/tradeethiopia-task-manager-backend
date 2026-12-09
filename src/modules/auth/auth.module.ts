import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Otp, OtpSchema } from '../../database/schemas/otp.schema';
import { Session, SessionSchema } from '../../database/schemas/session.schema';
import { User, UserSchema } from '../../database/schemas/user.schema';
import { SmtpMailModule } from '../../infrastructure/email/smtp-mail.module';
import { AuthService } from './auth.service';
import { AuthController } from './controller/auth.controller';

@Module({
  imports: [
    ConfigModule,
    SmtpMailModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Session.name, schema: SessionSchema },
      { name: Otp.name, schema: OtpSchema },
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: Number(config.get('JWT_ACCESS_TTL_SECONDS') ?? 900) },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
  exports: [AuthService, JwtAuthGuard, JwtModule, MongooseModule],
})
export class AuthModule {}

import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import configuration from './configuration/configuration';
import { envValidationSchema } from './configuration/env.validation';
import { HealthController } from './common/health/health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { AuditLogModule } from './modules/misc/audit-log/audit-log.module';
import { CategoryModule } from './modules/core/category/category.module';
import { TaskModule } from './modules/core/task/task.module';
import { UserModule } from './modules/core/user/user.module';
import { DashboardModule } from './modules/core/dashboard/dashboard.module';
import { NotificationModule } from './modules/misc/notification/notification.module';
import { ReminderModule } from './modules/misc/reminder/reminder.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: envValidationSchema,
      validationOptions: { libraryOptions: { abortEarly: false, allowUnknown: true } },
    }),
    // Global rate limit (default: 30 requests per minute per IP)
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: config.getOrThrow<number>('rateLimit.ttlSeconds') * 1000,
          limit: config.getOrThrow<number>('rateLimit.limit'),
        },
      ],
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
      }),
    }),
    EventEmitterModule.forRoot(),
    AuditLogModule,
    AuthModule,
    CategoryModule,
    TaskModule,
    UserModule,
    DashboardModule,
    ReminderModule,
    NotificationModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

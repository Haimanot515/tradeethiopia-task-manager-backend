import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { Notification, NotificationSchema } from '../../../database/schemas/notification.schema';
import { User, UserSchema } from '../../../database/schemas/user.schema';
import { SmtpMailModule } from '../../../infrastructure/email/smtp-mail.module';
import { AuthModule } from '../../auth/auth.module';
import { NotificationController } from './controller/notification.controller';
import { NotificationListener } from './listeners/notification.listener';
import { EmailNotificationProvider } from './service/email-notification.provider';
import { NOTIFICATION_CHANNEL_PROVIDERS } from './service/notification-channel.provider';
import { NotificationService } from './service/notification.service';

@Module({
  imports: [
    AuthModule, // provides JwtAuthGuard
    SmtpMailModule,
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [NotificationController],
  providers: [
    NotificationService,
    NotificationListener,
    EmailNotificationProvider,
    {
      // Add more channels (SMS, push) here later, same as the Ehte project.
      provide: NOTIFICATION_CHANNEL_PROVIDERS,
      useFactory: (email: EmailNotificationProvider) => [email],
      inject: [EmailNotificationProvider],
    },
  ],
  exports: [NotificationService],
})
export class NotificationModule {}

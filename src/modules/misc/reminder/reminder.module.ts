import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

import { Task, TaskSchema } from '../../../database/schemas/task.schema';
import { User, UserSchema } from '../../../database/schemas/user.schema';
import { SmtpMailModule } from '../../../infrastructure/email/smtp-mail.module';
import { ReminderService } from './service/reminder.service';

@Module({
  imports: [
    ConfigModule,
    SmtpMailModule,
    MongooseModule.forFeature([
      { name: Task.name, schema: TaskSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [ReminderService],
})
export class ReminderModule {}

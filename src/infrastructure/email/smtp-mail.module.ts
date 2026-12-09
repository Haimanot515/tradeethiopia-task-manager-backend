import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { SmtpMailService } from './smtp-mail.service';

@Module({
  imports: [ConfigModule],
  providers: [SmtpMailService],
  exports: [SmtpMailService],
})
export class SmtpMailModule {}

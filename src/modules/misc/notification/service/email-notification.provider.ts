import { Injectable } from '@nestjs/common';

import { SmtpMailService } from '../../../../infrastructure/email/smtp-mail.service';
import {
  NotificationChannelMessage,
  NotificationChannelProvider,
  NotificationOutboundChannel,
} from './notification-channel.provider';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Wraps SmtpMailService for the EMAIL outbound channel.
@Injectable()
export class EmailNotificationProvider implements NotificationChannelProvider {
  readonly channel: NotificationOutboundChannel = 'EMAIL';

  constructor(private readonly mail: SmtpMailService) {}

  async send(message: NotificationChannelMessage): Promise<void> {
    if (!message.to.email) throw new Error('no_email_address');

    const text = `Hi ${message.to.name},\n\n${message.body}\n\nOpen TradeEthiopia Tasks to review it.`;
    const html =
      `<p>Hi ${escapeHtml(message.to.name)},</p>` +
      `<p>${escapeHtml(message.body)}</p>` +
      `<p>Open TradeEthiopia Tasks to review it.</p>`;

    await this.mail.send({ to: message.to.email, subject: message.title, text, html });
  }
}

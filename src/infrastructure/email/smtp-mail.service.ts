import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

import { OtpPurpose } from '../../common/enums/shared/otp-purpose.enum';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/** Accepts "Name <a@b.com>" or "a@b.com" and returns both parts (Brevo rejects the combined form). */
export function parseSender(raw: string): { name: string; email: string } {
  const match = /^\s*(?:"?([^"<]*)"?\s*)?<([^>]+)>\s*$/.exec(raw);
  if (match) return { name: (match[1] ?? '').trim() || 'TradeEthiopia', email: match[2].trim() };
  return { name: 'TradeEthiopia', email: raw.trim() };
}

/**
 * Sends email through the Brevo HTTP API when BREVO_API_KEY is set (works on hosts that block SMTP,
 * like Render's free plan). Otherwise falls back to SMTP, and in development just logs the email.
 */
@Injectable()
export class SmtpMailService {
  private readonly logger = new Logger(SmtpMailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly brevoKey: string;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST');
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');

    this.brevoKey = (this.config.get<string>('BREVO_API_KEY') ?? '').trim();
    this.from =
      this.config.get<string>('MAIL_FROM') || 'TradeEthiopia <no-reply@example.com>';

    this.transporter = host
      ? nodemailer.createTransport({
          host,
          port: Number(this.config.get('SMTP_PORT') ?? 587),
          secure: String(this.config.get('SMTP_SECURE')) === 'true',
          auth: user ? { user, pass } : undefined,
        })
      : null;

    if (this.brevoKey) this.logger.log('Email provider: Brevo HTTP API');
    else if (this.transporter) this.logger.log('Email provider: SMTP');
  }

  private async sendWithBrevo(args: { to: string; subject: string; text: string; html?: string }) {
    const res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': this.brevoKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: parseSender(this.from),
        to: [{ email: args.to }],
        subject: args.subject,
        textContent: args.text,
        htmlContent: args.html ?? `<p>${escapeHtml(args.text).replace(/\n/g, '<br>')}</p>`,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new Error(`Brevo API error ${res.status}: ${detail}`);
    }
  }

  async send(args: { to: string; subject: string; text: string; html?: string }): Promise<void> {
    if (this.brevoKey) {
      await this.sendWithBrevo(args);
      return;
    }

    if (!this.transporter) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('No email provider configured (set BREVO_API_KEY or SMTP_HOST)');
      }
      this.logger.warn(`No email provider configured. Email to ${args.to}\n${args.subject}\n${args.text}`);
      return;
    }

    await this.transporter.sendMail({ from: this.from, ...args });
  }

  async sendOtp(
    to: string,
    name: string,
    code: string,
    purpose: OtpPurpose,
    ttlMinutes: number,
  ): Promise<void> {
    const copy: Record<OtpPurpose, { subject: string; intro: string }> = {
      [OtpPurpose.LOGIN]: {
        subject: 'Your TradeEthiopia login code',
        intro: 'Use this code to finish signing in:',
      },
      [OtpPurpose.PASSWORD_RESET]: {
        subject: 'Your TradeEthiopia password reset code',
        intro: 'Use this code to reset your password:',
      },
      [OtpPurpose.PASSWORD_CHANGE]: {
        subject: 'Your TradeEthiopia password change code',
        intro: 'Use this code to confirm your password change:',
      },
      [OtpPurpose.EMAIL_VERIFICATION]: {
        subject: 'Verify your TradeEthiopia email',
        intro: 'Use this code to verify your email address and finish creating your account:',
      },
    };
    const { subject, intro } = copy[purpose];

    const text =
      `Hi ${name},\n\n${intro} ${code}\n\n` +
      `It expires in ${ttlMinutes} minutes and can be used once. ` +
      `If this wasn't you, you can ignore this email.`;

    const html =
      `<p>Hi ${escapeHtml(name)},</p><p>${intro}</p>` +
      `<p style="font-size:28px;font-weight:700;letter-spacing:6px;display:inline-block;padding:12px 20px;border:2px dashed #999;border-radius:8px;user-select:all;-webkit-user-select:all;display:inline-block;padding:12px 20px;border:2px dashed #999;border-radius:8px;user-select:all;-webkit-user-select:all;display:inline-block;padding:12px 20px;border:2px dashed #999;border-radius:8px;user-select:all;-webkit-user-select:all">${code}</p>` +
      `<p>It expires in ${ttlMinutes} minutes and can be used once. ` +
      `If this wasn't you, you can ignore this email.</p>`;

    await this.send({ to, subject, text, html });
  }

  async sendReminder(to: string, name: string, taskTitle: string, deadlineText: string): Promise<void> {
    const subject = `Reminder: "${taskTitle}" is due soon`;

    const text =
      `Hi ${name},\n\nYour task "${taskTitle}" is due within the next 24 hours.\n` +
      `Deadline: ${deadlineText}\n\nOpen TradeEthiopia to review it.`;

    const html =
      `<p>Hi ${escapeHtml(name)},</p>` +
      `<p>Your task <strong>${escapeHtml(taskTitle)}</strong> is due within the next 24 hours.</p>` +
      `<p><strong>Deadline:</strong> ${escapeHtml(deadlineText)}</p>` +
      `<p>Open TradeEthiopia to review it.</p>`;

    await this.send({ to, subject, text, html });
  }
}

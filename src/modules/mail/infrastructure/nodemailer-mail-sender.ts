import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import {
  MailSender,
  SendDailyReminderEmailInput,
  SendLetterNoticeEmailInput,
  SendLetterReadyEmailInput,
  SendPasswordResetEmailInput,
  SendSharedLetterArrivedEmailInput,
} from '../domain/mail-sender';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

// Display names are typed by users; keep them on one line so they can't break a header.
function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function greeting(recipientName: string | null): { text: string; html: string } {
  if (!recipientName) return { text: 'Hi,', html: '<p>Hi,</p>' };
  return { text: `Hi ${oneLine(recipientName)},`, html: `<p>Hi ${escapeHtml(oneLine(recipientName))},</p>` };
}

function stopFooter(stopLink: string): { text: string; html: string } {
  return {
    text: `You got this because someone wrote to this address on Mood Diary. Don't want letters from Mood Diary? ${stopLink}`,
    html: `<p style="color:#888;font-size:12px">You got this because someone wrote to this address on Mood Diary. <a href="${stopLink}">Don't want letters from Mood Diary?</a></p>`,
  };
}

@Injectable()
export class NodemailerMailSender implements MailSender {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: ConfigService) {
    this.transporter = createTransport({
      host: config.get<string>('SMTP_HOST'),
      port: config.get<number>('SMTP_PORT'),
      secure: config.get<number>('SMTP_PORT') === 465,
      auth: {
        user: config.get<string>('SMTP_USER'),
        pass: config.get<string>('SMTP_PASSWORD'),
      },
    });
    this.from = config.get<string>('MAIL_FROM', 'no-reply@mood-diary.app');
  }

  async sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: 'Reset your Mood Diary password',
      text: `Open this link to reset your password: ${input.resetLink}\n\nThis link expires soon and can only be used once. If you didn't request this, you can ignore this email.`,
      html: `<p>Open this link to reset your password:</p><p><a href="${input.resetLink}">${input.resetLink}</a></p><p>This link expires soon and can only be used once. If you didn't request this, you can ignore this email.</p>`,
    });
  }

  async sendLetterReadyEmail(input: SendLetterReadyEmailInput): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: 'A letter from your past self has arrived 💌',
      text: `The letter you sealed ${input.sealedAgo} is ready to open.

Open it here: ${input.openLink}

Only you can read it, inside Mood Diary.`,
      html: `<p>The letter you sealed <strong>${input.sealedAgo}</strong> is ready to open.</p><p><a href="${input.openLink}">Open your letter</a></p><p>Only you can read it, inside Mood Diary.</p>`,
    });
  }

  async sendDailyReminderEmail(input: SendDailyReminderEmailInput): Promise<void> {
    const name = escapeHtml(input.displayName);
    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: 'How are you feeling today? ♡',
      text: `Hi ${input.displayName},

Your diary is saving a little space for today. Take a moment to note how you feel: ${input.writeLink}

You can change or turn off this reminder in your profile: ${input.settingsLink}`,
      html: `<p>Hi ${name},</p><p>Your diary is saving a little space for today. Take a moment to note how you feel ♡</p><p><a href="${input.writeLink}">Write today's page</a></p><p style="color:#888;font-size:12px">You can change or turn off this reminder in <a href="${input.settingsLink}">your profile</a>.</p>`,
    });
  }

  async sendLetterNoticeEmail(input: SendLetterNoticeEmailInput): Promise<void> {
    const sender = input.senderName ? oneLine(input.senderName) : "Someone who's thinking of you";
    const hi = greeting(input.recipientName);
    const footer = stopFooter(input.stopLink);
    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: `${sender} sealed a letter for you`,
      list: { unsubscribe: input.stopLink },
      text: `${hi.text}

${sender} wrote you a letter on Mood Diary and sealed it. It opens ${input.opensIn}, and until then not even they can read it.

See it waiting for you: ${input.openLink}

${footer.text}`,
      html: `${hi.html}<p><strong>${escapeHtml(sender)}</strong> wrote you a letter on Mood Diary and sealed it. It opens <strong>${input.opensIn}</strong>, and until then not even they can read it.</p><p><a href="${input.openLink}">See it waiting for you</a></p>${footer.html}`,
    });
  }

  async sendSharedLetterArrivedEmail(input: SendSharedLetterArrivedEmailInput): Promise<void> {
    const sender = input.senderName ? oneLine(input.senderName) : "someone who's thinking of you";
    const hi = greeting(input.recipientName);
    const footer = stopFooter(input.stopLink);
    await this.transporter.sendMail({
      from: this.from,
      to: input.to,
      subject: `A letter from ${sender} has arrived`,
      list: { unsubscribe: input.stopLink },
      text: `${hi.text}

The letter ${sender} sealed for you ${input.sealedAgo} is ready to open.

Open it here: ${input.openLink}

${footer.text}`,
      html: `${hi.html}<p>The letter <strong>${escapeHtml(sender)}</strong> sealed for you ${input.sealedAgo} is ready to open.</p><p><a href="${input.openLink}">Open your letter</a></p>${footer.html}`,
    });
  }
}

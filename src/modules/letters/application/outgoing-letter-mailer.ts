import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MAIL_SENDER, MailSender } from '../../mail/domain/mail-sender';
import {
  OUTGOING_LETTER_REPOSITORY,
  OutgoingLetterEmail,
  OutgoingLetterRepository,
  OutgoingLetterWithSender,
  emailHash,
  visibleSenderName,
} from '../domain/outgoing-letter.repository';
import { sealedAgo } from './send-due-letter-emails.use-case';

const DAY_MS = 24 * 60 * 60 * 1000;
const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

export function opensIn(deliverAt: Date, now: Date): string {
  const days = Math.max(1, Math.round((deliverAt.getTime() - now.getTime()) / DAY_MS));
  if (days < 45) return relative.format(days, 'day');
  if (days < 330) return relative.format(Math.round(days / 30.44), 'month');
  return relative.format(Math.round(days / 365.25), 'year');
}

export type MailOutcome = 'sent' | 'skipped' | 'failed' | 'taken';

// The emails carry the sender's name (unless anonymous) and a link, never the letter's words (ADR-007).
@Injectable()
export class OutgoingLetterMailer {
  private readonly logger = new Logger(OutgoingLetterMailer.name);

  constructor(
    @Inject(OUTGOING_LETTER_REPOSITORY) private readonly letterRepository: OutgoingLetterRepository,
    @Inject(MAIL_SENDER) private readonly mailSender: MailSender,
    private readonly config: ConfigService,
  ) {}

  async send(kind: OutgoingLetterEmail, letter: OutgoingLetterWithSender, now: Date): Promise<MailOutcome> {
    if (!(await this.letterRepository.claimEmail(kind, letter.id, now))) return 'taken';
    // Stays claimed, so an address that opted out is never retried.
    if (await this.letterRepository.isOptedOut(emailHash(letter.recipientEmail))) return 'skipped';

    const baseUrl = this.config.get<string>('FRONTEND_APP_URL', 'http://localhost:3000').replace(/\/+$/, '');
    const common = {
      to: letter.recipientEmail,
      senderName: visibleSenderName(letter),
      recipientName: letter.recipientName,
      openLink: `${baseUrl}/l/${letter.accessToken}`,
      stopLink: `${baseUrl}/l/${letter.accessToken}/stop`,
    };

    try {
      if (kind === 'notice') {
        await this.mailSender.sendLetterNoticeEmail({ ...common, opensIn: opensIn(letter.deliverAt, now) });
      } else {
        await this.mailSender.sendSharedLetterArrivedEmail({ ...common, sealedAgo: sealedAgo(letter.createdAt, now) });
      }
      return 'sent';
    } catch (error) {
      await this.letterRepository.releaseEmailClaim(kind, letter.id);
      this.logger.warn(
        `Outgoing letter ${letter.id}: ${kind} email failed, will retry (${error instanceof Error ? error.message : 'unknown error'})`,
      );
      return 'failed';
    }
  }
}

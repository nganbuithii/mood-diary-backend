import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SendDueLetterEmailsUseCase } from '../application/send-due-letter-emails.use-case';
import { SendOutgoingLetterEmailsUseCase } from '../application/send-outgoing-letter-emails.use-case';

@Injectable()
export class SendLetterEmailsScheduler {
  private readonly logger = new Logger(SendLetterEmailsScheduler.name);

  constructor(
    private readonly sendDueLetterEmailsUseCase: SendDueLetterEmailsUseCase,
    private readonly sendOutgoingLetterEmailsUseCase: SendOutgoingLetterEmailsUseCase,
  ) {}

  @Cron('5 * * * *', { name: 'send-letter-ready-emails', timeZone: 'UTC' })
  async run(): Promise<void> {
    try {
      const { sent, failed } = await this.sendDueLetterEmailsUseCase.execute();
      if (sent > 0 || failed > 0) this.logger.log(`Letter emails: ${sent} sent, ${failed} will retry`);
    } catch (error) {
      this.logger.error('Sending letter emails failed', error instanceof Error ? error.stack : error);
    }
    try {
      const { sent, skipped, failed } = await this.sendOutgoingLetterEmailsUseCase.execute();
      if (sent > 0 || skipped > 0 || failed > 0) {
        this.logger.log(`Emails for letters to others: ${sent} sent, ${skipped} opted out, ${failed} will retry`);
      }
    } catch (error) {
      this.logger.error('Sending emails for letters to others failed', error instanceof Error ? error.stack : error);
    }
  }
}

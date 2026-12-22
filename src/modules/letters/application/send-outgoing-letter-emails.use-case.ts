import { Inject, Injectable } from '@nestjs/common';
import {
  OUTGOING_LETTER_REPOSITORY,
  OutgoingLetterEmail,
  OutgoingLetterRepository,
} from '../domain/outgoing-letter.repository';
import { OutgoingLetterMailer } from './outgoing-letter-mailer';

const BATCH_SIZE = 50;

export interface SendOutgoingLetterEmailsResult {
  sent: number;
  skipped: number;
  failed: number;
}

@Injectable()
export class SendOutgoingLetterEmailsUseCase {
  constructor(
    @Inject(OUTGOING_LETTER_REPOSITORY) private readonly letterRepository: OutgoingLetterRepository,
    private readonly mailer: OutgoingLetterMailer,
  ) {}

  async execute(now: Date = new Date()): Promise<SendOutgoingLetterEmailsResult> {
    const result: SendOutgoingLetterEmailsResult = { sent: 0, skipped: 0, failed: 0 };
    for (const kind of ['notice', 'delivery'] as OutgoingLetterEmail[]) {
      let afterId: string | undefined;
      for (;;) {
        const batch = await this.letterRepository.findPendingEmails(kind, now, BATCH_SIZE, afterId);
        for (const letter of batch) {
          const outcome = await this.mailer.send(kind, letter, now);
          if (outcome !== 'taken') result[outcome]++;
        }
        if (batch.length < BATCH_SIZE) break;
        afterId = batch[batch.length - 1].id;
      }
    }
    return result;
  }
}

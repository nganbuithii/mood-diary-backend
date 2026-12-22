import { Inject, Injectable } from '@nestjs/common';
import { LetterLockedError } from '../domain/letter-locked.error';
import { LetterNotFoundError } from '../domain/letter-not-found.error';
import { OUTGOING_LETTER_REPOSITORY, OutgoingLetterRepository } from '../domain/outgoing-letter.repository';

export const CANCEL_LOCK_HOURS = 24;
const CANCEL_LOCK_MS = CANCEL_LOCK_HOURS * 60 * 60 * 1000;

// The last day belongs to the recipient's anticipation: they already got the "a letter is waiting" email.
@Injectable()
export class CancelSentLetterUseCase {
  constructor(
    @Inject(OUTGOING_LETTER_REPOSITORY) private readonly letterRepository: OutgoingLetterRepository,
  ) {}

  async execute(senderId: string, id: string, now: Date = new Date()): Promise<void> {
    const letter = await this.letterRepository.findBySenderAndId(senderId, id);
    if (!letter) throw new LetterNotFoundError();
    if (letter.deliverAt.getTime() - now.getTime() <= CANCEL_LOCK_MS) throw new LetterLockedError(CANCEL_LOCK_HOURS);
    if (!(await this.letterRepository.delete(senderId, id))) throw new LetterNotFoundError();
  }
}

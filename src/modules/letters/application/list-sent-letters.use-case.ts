import { Inject, Injectable } from '@nestjs/common';
import { Mood } from '../../../shared/mood';
import { SentLetterStatus, sentLetterStatus } from '../domain/letter-status';
import { CANCEL_LOCK_HOURS } from './cancel-sent-letter.use-case';
import { OUTGOING_LETTER_REPOSITORY, OutgoingLetterRepository } from '../domain/outgoing-letter.repository';

export interface SentLetterSummary {
  id: string;
  recipientEmail: string;
  recipientName: string | null;
  isAnonymous: boolean;
  deliverAt: Date;
  createdAt: Date;
  status: SentLetterStatus;
  moodAtWriting: Mood | null;
  postedFrom: string | null;
  cancellableUntil: Date;
}

@Injectable()
export class ListSentLettersUseCase {
  constructor(
    @Inject(OUTGOING_LETTER_REPOSITORY) private readonly letterRepository: OutgoingLetterRepository,
  ) {}

  async execute(senderId: string, now: Date = new Date()): Promise<SentLetterSummary[]> {
    const letters = await this.letterRepository.findManyBySender(senderId);
    return letters.map((letter) => toSentLetterSummary(letter, now));
  }
}

export function toSentLetterSummary(
  letter: Omit<SentLetterSummary, 'status' | 'cancellableUntil'> & { openedAt: Date | null },
  now: Date,
): SentLetterSummary {
  return {
    id: letter.id,
    recipientEmail: letter.recipientEmail,
    recipientName: letter.recipientName,
    isAnonymous: letter.isAnonymous,
    deliverAt: letter.deliverAt,
    createdAt: letter.createdAt,
    status: sentLetterStatus(letter, now),
    moodAtWriting: letter.moodAtWriting,
    postedFrom: letter.postedFrom,
    cancellableUntil: new Date(letter.deliverAt.getTime() - CANCEL_LOCK_HOURS * 60 * 60 * 1000),
  };
}

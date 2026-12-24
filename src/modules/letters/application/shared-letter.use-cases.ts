import { Inject, Injectable } from '@nestjs/common';
import { Mood } from '../../../shared/mood';
import { Song } from '../../songs/domain/song-catalog';
import { fromSongSnapshot } from '../../songs/domain/song-snapshot';
import { LetterStatus, letterStatus } from '../domain/letter-status';
import { LetterNotFoundError } from '../domain/letter-not-found.error';
import { LetterSealedError } from '../domain/letter-sealed.error';
import {
  ACCESS_TOKEN_PATTERN,
  OUTGOING_LETTER_REPOSITORY,
  OutgoingLetterRepository,
  OutgoingLetterWithSender,
  emailHash,
  visibleSenderName,
} from '../domain/outgoing-letter.repository';

export interface SharedLetterView {
  senderName: string | null;
  recipientName: string | null;
  deliverAt: Date;
  createdAt: Date;
  status: LetterStatus;
  moodAtWriting: Mood | null;
  postedFrom: string | null;
}

export type OpenedSharedLetter = SharedLetterView & { body: string; song: Song | null; openedAt: Date };

function toView(letter: OutgoingLetterWithSender, now: Date): SharedLetterView {
  return {
    senderName: visibleSenderName(letter),
    recipientName: letter.recipientName,
    deliverAt: letter.deliverAt,
    createdAt: letter.createdAt,
    status: letterStatus(letter, now),
    moodAtWriting: letter.moodAtWriting,
    postedFrom: letter.postedFrom,
  };
}

// The link is the only key: anyone holding it is treated as the recipient (ADR-007).
abstract class SharedLetterLookup {
  constructor(protected readonly letterRepository: OutgoingLetterRepository) {}

  protected async find(accessToken: string): Promise<OutgoingLetterWithSender> {
    const letter = ACCESS_TOKEN_PATTERN.test(accessToken) ? await this.letterRepository.findByToken(accessToken) : null;
    if (!letter) throw new LetterNotFoundError();
    return letter;
  }
}

@Injectable()
export class ViewSharedLetterUseCase extends SharedLetterLookup {
  constructor(@Inject(OUTGOING_LETTER_REPOSITORY) letterRepository: OutgoingLetterRepository) {
    super(letterRepository);
  }

  async execute(accessToken: string, now: Date = new Date()): Promise<SharedLetterView> {
    return toView(await this.find(accessToken), now);
  }
}

@Injectable()
export class OpenSharedLetterUseCase extends SharedLetterLookup {
  constructor(@Inject(OUTGOING_LETTER_REPOSITORY) letterRepository: OutgoingLetterRepository) {
    super(letterRepository);
  }

  async execute(accessToken: string, now: Date = new Date()): Promise<OpenedSharedLetter> {
    const letter = await this.find(accessToken);
    if (letterStatus(letter, now) === 'sealed') throw new LetterSealedError(letter.deliverAt);
    const openedAt = letter.openedAt ?? now;
    if (!letter.openedAt) await this.letterRepository.markOpened(letter.id, now);
    return { ...toView({ ...letter, openedAt }, now), body: letter.body, song: fromSongSnapshot(letter), openedAt };
  }
}

@Injectable()
export class StopLettersToRecipientUseCase extends SharedLetterLookup {
  constructor(@Inject(OUTGOING_LETTER_REPOSITORY) letterRepository: OutgoingLetterRepository) {
    super(letterRepository);
  }

  async execute(accessToken: string): Promise<void> {
    const letter = await this.find(accessToken);
    await this.letterRepository.optOut(emailHash(letter.recipientEmail));
  }
}

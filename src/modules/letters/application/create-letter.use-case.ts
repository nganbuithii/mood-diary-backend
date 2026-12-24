import { Inject, Injectable } from '@nestjs/common';
import { Mood } from '../../../shared/mood';
import { SONG_CATALOG, SongCatalog } from '../../songs/domain/song-catalog';
import {
  FUTURE_LETTER_REPOSITORY,
  FutureLetterEntity,
  FutureLetterRepository,
  MAX_LETTER_LENGTH,
  MAX_SEALED_LETTERS,
} from '../domain/future-letter.repository';
import { InvalidLetterError } from '../domain/invalid-letter.error';
import { LetterLimitReachedError } from '../domain/letter-limit-reached.error';
import { Province } from '../domain/provinces';
import { resolveLetterSong } from './resolve-letter-song';

const HOUR_MS = 60 * 60 * 1000;
export const MIN_DELIVERY_DELAY_MS = 6 * HOUR_MS;
export const MAX_DELIVERY_DELAY_MS = (10 * 366 + 2) * 24 * HOUR_MS;

/** Shared by letters to yourself and letters to someone else. Returns the trimmed body. */
export function validateLetter(rawBody: string, deliverAt: Date, now: Date): string {
  const body = rawBody.trim();
  if (!body) throw new InvalidLetterError('A letter needs a few words');
  if (body.length > MAX_LETTER_LENGTH) {
    throw new InvalidLetterError(`A letter can be up to ${MAX_LETTER_LENGTH} characters`);
  }

  const delay = deliverAt.getTime() - now.getTime();
  if (Number.isNaN(delay) || delay < MIN_DELIVERY_DELAY_MS) {
    throw new InvalidLetterError('Pick a delivery day from tomorrow on');
  }
  if (delay > MAX_DELIVERY_DELAY_MS) throw new InvalidLetterError('A letter can wait up to 10 years');
  return body;
}

export interface CreateLetterInput {
  userId: string;
  body: string;
  deliverAt: Date;
  moodAtWriting?: Mood;
  postedFrom?: Province;
  songId?: string;
}

@Injectable()
export class CreateLetterUseCase {
  constructor(
    @Inject(FUTURE_LETTER_REPOSITORY) private readonly letterRepository: FutureLetterRepository,
    @Inject(SONG_CATALOG) private readonly songCatalog: SongCatalog,
  ) {}

  async execute(input: CreateLetterInput, now: Date = new Date()): Promise<FutureLetterEntity> {
    const body = validateLetter(input.body, input.deliverAt, now);

    const sealed = await this.letterRepository.countSealedByUser(input.userId, now);
    if (sealed >= MAX_SEALED_LETTERS) throw new LetterLimitReachedError(MAX_SEALED_LETTERS);

    return this.letterRepository.create({
      userId: input.userId,
      body,
      moodAtWriting: input.moodAtWriting ?? null,
      postedFrom: input.postedFrom ?? null,
      song: await resolveLetterSong(this.songCatalog, input.songId),
      deliverAt: input.deliverAt,
    });
  }
}

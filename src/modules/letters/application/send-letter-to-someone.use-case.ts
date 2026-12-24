import { Inject, Injectable } from '@nestjs/common';
import { Mood } from '../../../shared/mood';
import { SONG_CATALOG, SongCatalog } from '../../songs/domain/song-catalog';
import { InvalidLetterError } from '../domain/invalid-letter.error';
import { LetterLimitReachedError } from '../domain/letter-limit-reached.error';
import {
  MAX_OUTGOING_LETTERS_PER_DAY,
  MAX_RECIPIENT_NAME_LENGTH,
  MAX_WAITING_OUTGOING_LETTERS,
  OUTGOING_LETTER_REPOSITORY,
  OutgoingLetterRepository,
  OutgoingLetterWithSender,
  emailHash,
  newAccessToken,
  normalizeEmail,
} from '../domain/outgoing-letter.repository';
import { Province } from '../domain/provinces';
import { RecipientUnreachableError } from '../domain/recipient-unreachable.error';
import { validateLetter } from './create-letter.use-case';
import { OutgoingLetterMailer } from './outgoing-letter-mailer';
import { resolveLetterSong } from './resolve-letter-song';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SendLetterToSomeoneInput {
  senderId: string;
  recipientEmail: string;
  recipientName?: string;
  isAnonymous?: boolean;
  body: string;
  deliverAt: Date;
  moodAtWriting?: Mood;
  postedFrom?: Province;
  songId?: string;
}

@Injectable()
export class SendLetterToSomeoneUseCase {
  constructor(
    @Inject(OUTGOING_LETTER_REPOSITORY) private readonly letterRepository: OutgoingLetterRepository,
    private readonly mailer: OutgoingLetterMailer,
    @Inject(SONG_CATALOG) private readonly songCatalog: SongCatalog,
  ) {}

  async execute(input: SendLetterToSomeoneInput, now: Date = new Date()): Promise<OutgoingLetterWithSender> {
    const body = validateLetter(input.body, input.deliverAt, now);
    const recipientEmail = normalizeEmail(input.recipientEmail);
    const recipientName = input.recipientName?.trim() || null;
    if (recipientName && recipientName.length > MAX_RECIPIENT_NAME_LENGTH) {
      throw new InvalidLetterError(`A name can be up to ${MAX_RECIPIENT_NAME_LENGTH} characters`);
    }

    const sender = await this.letterRepository.findSender(input.senderId);
    if (!sender) throw new InvalidLetterError('Your account could not be found');
    if (normalizeEmail(sender.email) === recipientEmail) {
      throw new InvalidLetterError('To write to yourself, send a letter to future you');
    }
    if (await this.letterRepository.isOptedOut(emailHash(recipientEmail))) throw new RecipientUnreachableError();

    // Soft limits, like the 50 sealed letters to yourself: counted before writing, backed by @Throttle.
    const sentToday = await this.letterRepository.countCreatedSince(input.senderId, new Date(now.getTime() - DAY_MS));
    if (sentToday >= MAX_OUTGOING_LETTERS_PER_DAY) {
      throw new LetterLimitReachedError(
        MAX_OUTGOING_LETTERS_PER_DAY,
        `You can send up to ${MAX_OUTGOING_LETTERS_PER_DAY} letters a day to other people`,
      );
    }
    const waiting = await this.letterRepository.countWaitingBySender(input.senderId, now);
    if (waiting >= MAX_WAITING_OUTGOING_LETTERS) {
      throw new LetterLimitReachedError(
        MAX_WAITING_OUTGOING_LETTERS,
        `You already have ${MAX_WAITING_OUTGOING_LETTERS} letters on their way to other people`,
      );
    }

    const letter = await this.letterRepository.create({
      senderId: input.senderId,
      recipientEmail,
      recipientName,
      isAnonymous: input.isAnonymous ?? false,
      accessToken: newAccessToken(),
      body,
      moodAtWriting: input.moodAtWriting ?? null,
      postedFrom: input.postedFrom ?? null,
      song: await resolveLetterSong(this.songCatalog, input.songId),
      deliverAt: input.deliverAt,
    });

    // Best effort: if it fails, the hourly job sends the notice instead.
    await this.mailer.send('notice', letter, now);
    return letter;
  }
}

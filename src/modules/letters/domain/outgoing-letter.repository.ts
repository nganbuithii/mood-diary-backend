import { createHash, randomBytes } from 'crypto';
import { Mood } from '../../../shared/mood';
import { Song } from '../../songs/domain/song-catalog';
import { SongSnapshot } from '../../songs/domain/song-snapshot';

export const MAX_RECIPIENT_NAME_LENGTH = 60;
export const MAX_OUTGOING_LETTERS_PER_DAY = 3;
export const MAX_WAITING_OUTGOING_LETTERS = 20;
const ACCESS_TOKEN_BYTES = 32;

export interface OutgoingLetterEntity extends SongSnapshot {
  id: string;
  senderId: string;
  recipientEmail: string;
  recipientName: string | null;
  isAnonymous: boolean;
  accessToken: string;
  body: string;
  moodAtWriting: Mood | null;
  postedFrom: string | null;
  deliverAt: Date;
  openedAt: Date | null;
  noticeSentAt: Date | null;
  noticeAttempts: number;
  deliveryEmailSentAt: Date | null;
  deliveryEmailAttempts: number;
  createdAt: Date;
}

export type OutgoingLetterWithSender = OutgoingLetterEntity & { senderName: string };

/** The only name a recipient may be given, on the page or by email: null when the sender stayed anonymous. */
export function visibleSenderName(letter: OutgoingLetterWithSender): string | null {
  return letter.isAnonymous ? null : letter.senderName;
}

export interface CreateOutgoingLetterInput {
  senderId: string;
  recipientEmail: string;
  recipientName: string | null;
  isAnonymous: boolean;
  accessToken: string;
  body: string;
  moodAtWriting: Mood | null;
  postedFrom: string | null;
  song: Song | null;
  deliverAt: Date;
}

export interface LetterSender {
  email: string;
  displayName: string;
}

/** The "a letter is waiting for you" email sent when it is sealed, and the "it has arrived" one on the day. */
export type OutgoingLetterEmail = 'notice' | 'delivery';

export interface OutgoingLetterRepository {
  findSender(senderId: string): Promise<LetterSender | null>;
  create(input: CreateOutgoingLetterInput): Promise<OutgoingLetterWithSender>;
  findManyBySender(senderId: string): Promise<OutgoingLetterEntity[]>;
  findBySenderAndId(senderId: string, id: string): Promise<OutgoingLetterEntity | null>;
  countCreatedSince(senderId: string, since: Date): Promise<number>;
  countWaitingBySender(senderId: string, now: Date): Promise<number>;
  delete(senderId: string, id: string): Promise<boolean>;
  findByToken(accessToken: string): Promise<OutgoingLetterWithSender | null>;
  /** Sets openedAt only the first time. */
  markOpened(id: string, openedAt: Date): Promise<void>;
  findPendingEmails(kind: OutgoingLetterEmail, now: Date, take: number, afterId?: string): Promise<OutgoingLetterWithSender[]>;
  /** Marks the email as sent before sending, so two runs never both send it. */
  claimEmail(kind: OutgoingLetterEmail, id: string, now: Date): Promise<boolean>;
  /** A no-op if the letter has since been deleted. */
  releaseEmailClaim(kind: OutgoingLetterEmail, id: string): Promise<void>;
  isOptedOut(emailHash: string): Promise<boolean>;
  optOut(emailHash: string): Promise<void>;
}

export const OUTGOING_LETTER_REPOSITORY = Symbol('OUTGOING_LETTER_REPOSITORY');

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailHash(email: string): string {
  return createHash('sha256').update(normalizeEmail(email)).digest('hex');
}

export function newAccessToken(): string {
  return randomBytes(ACCESS_TOKEN_BYTES).toString('base64url');
}

export const ACCESS_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

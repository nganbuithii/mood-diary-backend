import { toSongSnapshot } from '../../../songs/domain/song-snapshot';
import { MAX_EMAIL_ATTEMPTS } from '../../domain/future-letter.repository';
import {
  CreateOutgoingLetterInput,
  LetterSender,
  OutgoingLetterEmail,
  OutgoingLetterEntity,
  OutgoingLetterRepository,
  OutgoingLetterWithSender,
} from '../../domain/outgoing-letter.repository';

const FIELDS = {
  notice: { sentAt: 'noticeSentAt', attempts: 'noticeAttempts' },
  delivery: { sentAt: 'deliveryEmailSentAt', attempts: 'deliveryEmailAttempts' },
} as const;

export class InMemoryOutgoingLetterRepository implements OutgoingLetterRepository {
  private nextId = 1;
  public optedOut = new Set<string>();

  constructor(
    public letters: OutgoingLetterEntity[] = [],
    public senders: Record<string, LetterSender> = { 'user-1': { email: 'ngan@test.dev', displayName: 'Ngan' } },
  ) {}

  private withSender(letter: OutgoingLetterEntity): OutgoingLetterWithSender {
    return { ...letter, senderName: this.senders[letter.senderId]?.displayName ?? 'Someone' };
  }

  findSender(senderId: string): Promise<LetterSender | null> {
    return Promise.resolve(this.senders[senderId] ?? null);
  }

  create({ song, ...input }: CreateOutgoingLetterInput): Promise<OutgoingLetterWithSender> {
    const letter: OutgoingLetterEntity = {
      ...input,
      ...toSongSnapshot(song),
      id: `sent-${this.nextId++}`,
      openedAt: null,
      noticeSentAt: null,
      noticeAttempts: 0,
      deliveryEmailSentAt: null,
      deliveryEmailAttempts: 0,
      createdAt: new Date(),
    };
    this.letters.push(letter);
    return Promise.resolve(this.withSender(letter));
  }

  findManyBySender(senderId: string): Promise<OutgoingLetterEntity[]> {
    return Promise.resolve(this.letters.filter((letter) => letter.senderId === senderId));
  }

  findBySenderAndId(senderId: string, id: string): Promise<OutgoingLetterEntity | null> {
    return Promise.resolve(this.letters.find((letter) => letter.id === id && letter.senderId === senderId) ?? null);
  }

  countCreatedSince(senderId: string, since: Date): Promise<number> {
    return Promise.resolve(this.letters.filter((letter) => letter.senderId === senderId && letter.createdAt >= since).length);
  }

  countWaitingBySender(senderId: string, now: Date): Promise<number> {
    return Promise.resolve(this.letters.filter((letter) => letter.senderId === senderId && letter.deliverAt > now).length);
  }

  delete(senderId: string, id: string): Promise<boolean> {
    const before = this.letters.length;
    this.letters = this.letters.filter((letter) => !(letter.id === id && letter.senderId === senderId));
    return Promise.resolve(this.letters.length < before);
  }

  findByToken(accessToken: string): Promise<OutgoingLetterWithSender | null> {
    const letter = this.letters.find((item) => item.accessToken === accessToken);
    return Promise.resolve(letter ? this.withSender(letter) : null);
  }

  markOpened(id: string, openedAt: Date): Promise<void> {
    const letter = this.letters.find((item) => item.id === id);
    if (letter && !letter.openedAt) letter.openedAt = openedAt;
    return Promise.resolve();
  }

  findPendingEmails(kind: OutgoingLetterEmail, now: Date, take: number, afterId?: string): Promise<OutgoingLetterWithSender[]> {
    const { sentAt, attempts } = FIELDS[kind];
    return Promise.resolve(
      this.letters
        .filter(
          (letter) =>
            letter[sentAt] === null &&
            letter[attempts] < MAX_EMAIL_ATTEMPTS &&
            (kind === 'notice' ? letter.deliverAt > now : letter.deliverAt <= now && letter.openedAt === null) &&
            (!afterId || letter.id > afterId),
        )
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, take)
        .map((letter) => this.withSender(letter)),
    );
  }

  claimEmail(kind: OutgoingLetterEmail, id: string, now: Date): Promise<boolean> {
    const letter = this.letters.find((item) => item.id === id);
    const { sentAt } = FIELDS[kind];
    if (!letter || letter[sentAt]) return Promise.resolve(false);
    letter[sentAt] = now;
    return Promise.resolve(true);
  }

  releaseEmailClaim(kind: OutgoingLetterEmail, id: string): Promise<void> {
    const letter = this.letters.find((item) => item.id === id);
    const { sentAt, attempts } = FIELDS[kind];
    if (letter?.[sentAt]) {
      letter[sentAt] = null;
      letter[attempts]++;
    }
    return Promise.resolve();
  }

  isOptedOut(emailHash: string): Promise<boolean> {
    return Promise.resolve(this.optedOut.has(emailHash));
  }

  optOut(emailHash: string): Promise<void> {
    this.optedOut.add(emailHash);
    return Promise.resolve();
  }
}

export const TOKEN = 'A'.repeat(43);

export function buildOutgoingLetter(overrides: Partial<OutgoingLetterEntity> = {}): OutgoingLetterEntity {
  return {
    id: 'sent-a',
    senderId: 'user-1',
    recipientEmail: 'linh@test.dev',
    recipientName: 'Linh',
    isAnonymous: false,
    accessToken: TOKEN,
    body: 'Dear Linh, happy birthday.',
    moodAtWriting: 'HAPPY',
    postedFrom: null,
    ...toSongSnapshot(null),
    deliverAt: new Date('2026-12-01T01:00:00.000Z'),
    openedAt: null,
    noticeSentAt: null,
    noticeAttempts: 0,
    deliveryEmailSentAt: null,
    deliveryEmailAttempts: 0,
    createdAt: new Date('2026-10-01T09:00:00.000Z'),
    ...overrides,
  };
}

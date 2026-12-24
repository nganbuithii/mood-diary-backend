import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { toSongSnapshot } from '../../songs/domain/song-snapshot';
import { MAX_EMAIL_ATTEMPTS } from '../domain/future-letter.repository';
import {
  CreateOutgoingLetterInput,
  LetterSender,
  OutgoingLetterEmail,
  OutgoingLetterEntity,
  OutgoingLetterRepository,
  OutgoingLetterWithSender,
} from '../domain/outgoing-letter.repository';

const WITH_SENDER = { sender: { select: { displayName: true } } } as const;

type RowWithSender = OutgoingLetterEntity & { sender: { displayName: string } };

function withSenderName({ sender, ...letter }: RowWithSender): OutgoingLetterWithSender {
  return { ...letter, senderName: sender.displayName };
}

const EMAIL_FIELDS = {
  notice: { sentAt: 'noticeSentAt', attempts: 'noticeAttempts' },
  delivery: { sentAt: 'deliveryEmailSentAt', attempts: 'deliveryEmailAttempts' },
} as const;

@Injectable()
export class PrismaOutgoingLetterRepository implements OutgoingLetterRepository {
  constructor(private readonly prisma: PrismaService) {}

  findSender(senderId: string): Promise<LetterSender | null> {
    return this.prisma.user.findUnique({ where: { id: senderId }, select: { email: true, displayName: true } });
  }

  async create({ song, ...input }: CreateOutgoingLetterInput): Promise<OutgoingLetterWithSender> {
    const data = { ...input, ...toSongSnapshot(song) };
    return withSenderName(await this.prisma.outgoingLetter.create({ data, include: WITH_SENDER }));
  }

  findManyBySender(senderId: string): Promise<OutgoingLetterEntity[]> {
    return this.prisma.outgoingLetter.findMany({
      where: { senderId },
      orderBy: [{ deliverAt: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findBySenderAndId(senderId: string, id: string): Promise<OutgoingLetterEntity | null> {
    return this.prisma.outgoingLetter.findFirst({ where: { id, senderId } });
  }

  countCreatedSince(senderId: string, since: Date): Promise<number> {
    return this.prisma.outgoingLetter.count({ where: { senderId, createdAt: { gte: since } } });
  }

  countWaitingBySender(senderId: string, now: Date): Promise<number> {
    return this.prisma.outgoingLetter.count({ where: { senderId, deliverAt: { gt: now } } });
  }

  async delete(senderId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.outgoingLetter.deleteMany({ where: { id, senderId } });
    return count > 0;
  }

  async findByToken(accessToken: string): Promise<OutgoingLetterWithSender | null> {
    const row = await this.prisma.outgoingLetter.findUnique({ where: { accessToken }, include: WITH_SENDER });
    return row ? withSenderName(row) : null;
  }

  async markOpened(id: string, openedAt: Date): Promise<void> {
    await this.prisma.outgoingLetter.updateMany({ where: { id, openedAt: null }, data: { openedAt } });
  }

  async findPendingEmails(
    kind: OutgoingLetterEmail,
    now: Date,
    take: number,
    afterId?: string,
  ): Promise<OutgoingLetterWithSender[]> {
    const { sentAt, attempts } = EMAIL_FIELDS[kind];
    const where: Prisma.OutgoingLetterWhereInput = {
      [sentAt]: null,
      [attempts]: { lt: MAX_EMAIL_ATTEMPTS },
      id: afterId ? { gt: afterId } : undefined,
      // A notice that never went out before the day is pointless: the arrival email covers it.
      ...(kind === 'notice' ? { deliverAt: { gt: now } } : { deliverAt: { lte: now }, openedAt: null }),
    };
    const rows = await this.prisma.outgoingLetter.findMany({ where, include: WITH_SENDER, orderBy: { id: 'asc' }, take });
    return rows.map(withSenderName);
  }

  async claimEmail(kind: OutgoingLetterEmail, id: string, now: Date): Promise<boolean> {
    const { sentAt } = EMAIL_FIELDS[kind];
    const { count } = await this.prisma.outgoingLetter.updateMany({
      where: { id, [sentAt]: null },
      data: { [sentAt]: now },
    });
    return count > 0;
  }

  async releaseEmailClaim(kind: OutgoingLetterEmail, id: string): Promise<void> {
    const { sentAt, attempts } = EMAIL_FIELDS[kind];
    await this.prisma.outgoingLetter.updateMany({
      where: { id, [sentAt]: { not: null } },
      data: { [sentAt]: null, [attempts]: { increment: 1 } },
    });
  }

  async isOptedOut(emailHash: string): Promise<boolean> {
    return (await this.prisma.emailOptOut.count({ where: { emailHash } })) > 0;
  }

  async optOut(emailHash: string): Promise<void> {
    await this.prisma.emailOptOut.upsert({ where: { emailHash }, create: { emailHash }, update: {} });
  }
}

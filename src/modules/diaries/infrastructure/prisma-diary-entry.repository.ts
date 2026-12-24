import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  DiaryEntryEntity,
  DiaryEntryRepository,
  DiaryFeedPageQuery,
  MoodCount,
  UpsertDiaryEntryInput,
} from '../domain/diary-entry.repository';
import { Song } from '../../songs/domain/song-catalog';

const PRISMA_UNIQUE_CONSTRAINT_VIOLATION = 'P2002';
const PRISMA_RECORD_NOT_FOUND = 'P2025';
const NO_RETURN = { returnOn: null, returnOnHardDay: false, returnedAt: null, reply: null, repliedAt: null };

@Injectable()
export class PrismaDiaryEntryRepository implements DiaryEntryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(input: UpsertDiaryEntryInput): Promise<DiaryEntryEntity> {
    try {
      return await this.runUpsert(input);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PRISMA_UNIQUE_CONSTRAINT_VIOLATION
      ) {
        return this.runUpsert(input);
      }
      throw error;
    }
  }

  private runUpsert(input: UpsertDiaryEntryInput): Promise<DiaryEntryEntity> {
    return this.prisma.moodEntry.upsert({
      where: { userId_entryDate: { userId: input.userId, entryDate: input.entryDate } },
      create: {
        userId: input.userId,
        entryDate: input.entryDate,
        mood: input.mood,
        note: input.note,
        photoUrls: input.photoUrls ?? [],
        ...toSongColumns(input.song),
      },
      update: {
        mood: input.mood,
        note: input.note,
        photoUrls: input.photoUrls,
        ...toSongColumns(input.song),
        isFavorite: input.isFavorite,
        ...(input.resetReturn ? NO_RETURN : {}),
        deletedAt: null,
      },
    });
  }

  findManyByUserInRange(userId: string, from: Date, to: Date): Promise<DiaryEntryEntity[]> {
    return this.prisma.moodEntry.findMany({
      where: { userId, entryDate: { gte: from, lt: to }, deletedAt: null },
      orderBy: { entryDate: 'asc' },
    });
  }

  findByUserAndDate(userId: string, entryDate: Date): Promise<DiaryEntryEntity | null> {
    return this.prisma.moodEntry.findUnique({
      where: { userId_entryDate: { userId, entryDate }, deletedAt: null },
    });
  }

  countByUserOnOrBefore(userId: string, date: Date): Promise<number> {
    return this.prisma.moodEntry.count({
      where: { userId, entryDate: { lte: date }, deletedAt: null },
    });
  }

  findByUserOnOrBeforeAt(userId: string, date: Date, offset: number): Promise<DiaryEntryEntity | null> {
    return this.prisma.moodEntry.findFirst({
      where: { userId, entryDate: { lte: date }, deletedAt: null },
      orderBy: { entryDate: 'asc' },
      skip: offset,
    });
  }

  async findEntryDatesOnOrBefore(userId: string, date: Date): Promise<Date[]> {
    const rows = await this.prisma.moodEntry.findMany({
      where: { userId, entryDate: { lte: date }, deletedAt: null },
      select: { entryDate: true },
      orderBy: { entryDate: 'desc' },
    });
    return rows.map((row) => row.entryDate);
  }

  // entryDate is unique per user (@@unique([userId, entryDate])), so it alone gives a stable keyset order.
  findPageNewestFirst(query: DiaryFeedPageQuery): Promise<DiaryEntryEntity[]> {
    return this.prisma.moodEntry.findMany({
      where: {
        userId: query.userId,
        mood: query.mood,
        isFavorite: query.favorite ? true : undefined,
        deletedAt: null,
        entryDate: { gte: query.from, lt: minDate(query.to, query.before) },
      },
      orderBy: { entryDate: 'desc' },
      take: query.take,
    });
  }

  // The (userId, entryDate) unique key doubles as the ownership check: another user's entry is never matched.
  async setFavorite(userId: string, entryDate: Date, isFavorite: boolean): Promise<DiaryEntryEntity | null> {
    try {
      return await this.prisma.moodEntry.update({
        where: { userId_entryDate: { userId, entryDate }, deletedAt: null },
        data: { isFavorite },
      });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  findDeletedByUserAndDate(userId: string, entryDate: Date): Promise<DiaryEntryEntity | null> {
    return this.prisma.moodEntry.findUnique({
      where: { userId_entryDate: { userId, entryDate }, deletedAt: { not: null } },
    });
  }

  // updateMany so the "still live" check and the write happen in one statement.
  async softDelete(userId: string, entryDate: Date, deletedAt: Date): Promise<boolean> {
    const { count } = await this.prisma.moodEntry.updateMany({
      where: { userId, entryDate, deletedAt: null },
      data: { deletedAt },
    });
    return count > 0;
  }

  findDeletedBefore(cutoff: Date, take: number, afterId?: string): Promise<DiaryEntryEntity[]> {
    return this.prisma.moodEntry.findMany({
      where: { deletedAt: { lt: cutoff }, id: afterId ? { gt: afterId } : undefined },
      orderBy: { id: 'asc' },
      take,
    });
  }

  async purge(id: string, cutoff: Date): Promise<boolean> {
    const { count } = await this.prisma.moodEntry.deleteMany({
      where: { id, deletedAt: { lt: cutoff } },
    });
    return count > 0;
  }

  async countMoodsInRange(userId: string, from: Date, to: Date): Promise<MoodCount[]> {
    const rows = await this.prisma.moodEntry.groupBy({
      by: ['mood'],
      where: { userId, entryDate: { gte: from, lt: to }, deletedAt: null },
      _count: { _all: true },
    });
    return rows.map((row) => ({ mood: row.mood, count: row._count._all }));
  }
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === PRISMA_RECORD_NOT_FOUND;
}

function minDate(a: Date | undefined, b: Date | undefined): Date | undefined {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

function toSongColumns(song: Song | null | undefined) {
  if (song === undefined) return {};
  return {
    songExternalId: song?.id ?? null,
    songTitle: song?.title ?? null,
    songArtist: song?.artist ?? null,
    songArtworkUrl: song?.artworkUrl ?? null,
    songPreviewUrl: song?.previewUrl ?? null,
  };
}

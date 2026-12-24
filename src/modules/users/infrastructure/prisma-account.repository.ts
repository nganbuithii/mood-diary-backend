import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { AccountExportData, AccountRepository } from '../domain/account.repository';

const SONG_FIELDS = {
  songExternalId: true,
  songTitle: true,
  songArtist: true,
  songArtworkUrl: true,
  songPreviewUrl: true,
} as const;

@Injectable()
export class PrismaAccountRepository implements AccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findExportData(userId: string): Promise<AccountExportData | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        displayName: true,
        avatarUrl: true,
        createdAt: true,
        moodEntries: {
          where: { deletedAt: null },
          orderBy: { entryDate: 'asc' },
          select: {
            entryDate: true,
            mood: true,
            note: true,
            photoUrls: true,
            isFavorite: true,
            reply: true,
            repliedAt: true,
            ...SONG_FIELDS,
            createdAt: true,
            updatedAt: true,
          },
        },
        futureLetters: {
          orderBy: { createdAt: 'asc' },
          select: {
            body: true,
            moodAtWriting: true,
            postedFrom: true,
            deliverAt: true,
            openedAt: true,
            createdAt: true,
            ...SONG_FIELDS,
          },
        },
      },
    });
    if (!user) return null;

    const { moodEntries, futureLetters, ...profile } = user;
    return { profile, entries: moodEntries, letters: futureLetters };
  }

  async delete(userId: string): Promise<void> {
    await this.prisma.user.deleteMany({ where: { id: userId } });
  }
}

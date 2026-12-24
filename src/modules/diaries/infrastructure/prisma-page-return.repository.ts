import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { DiaryEntryEntity } from '../domain/diary-entry.repository';
import { PageReturnPlan, PageReturnRepository } from '../domain/page-return.repository';

@Injectable()
export class PrismaPageReturnRepository implements PageReturnRepository {
  constructor(private readonly prisma: PrismaService) {}

  async schedule(userId: string, entryDate: Date, plan: PageReturnPlan): Promise<DiaryEntryEntity | null> {
    await this.prisma.moodEntry.updateMany({
      where: { userId, entryDate, deletedAt: null },
      data: { returnOn: plan.returnOn, returnOnHardDay: plan.returnOnHardDay, returnedAt: null },
    });
    return this.findLive(userId, entryDate);
  }

  findDue(userId: string, today: Date): Promise<DiaryEntryEntity[]> {
    return this.prisma.moodEntry.findMany({
      where: { userId, returnOn: { lte: today }, returnedAt: null, deletedAt: null },
      orderBy: [{ returnOn: 'asc' }, { entryDate: 'asc' }],
    });
  }

  findForHardDay(userId: string, today: Date): Promise<DiaryEntryEntity | null> {
    return this.prisma.moodEntry.findFirst({
      where: { userId, returnOnHardDay: true, entryDate: { lt: today }, returnedAt: null, deletedAt: null },
      orderBy: { entryDate: 'asc' },
    });
  }

  async markReturned(userId: string, entryDate: Date, at: Date): Promise<DiaryEntryEntity | null> {
    await this.prisma.moodEntry.updateMany({
      where: { userId, entryDate, returnedAt: null, deletedAt: null },
      data: { returnedAt: at },
    });
    return this.findLive(userId, entryDate);
  }

  async setReply(userId: string, entryDate: Date, reply: string | null, at: Date): Promise<DiaryEntryEntity | null> {
    await this.prisma.moodEntry.updateMany({
      where: { userId, entryDate, deletedAt: null },
      data: { reply, repliedAt: reply === null ? null : at },
    });
    return this.findLive(userId, entryDate);
  }

  private findLive(userId: string, entryDate: Date): Promise<DiaryEntryEntity | null> {
    return this.prisma.moodEntry.findUnique({
      where: { userId_entryDate: { userId, entryDate }, deletedAt: null },
    });
  }
}

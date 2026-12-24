import { Inject, Injectable } from '@nestjs/common';
import { DiaryEntryNotFoundError } from '../domain/diary-entry-not-found.error';
import { DiaryEntryEntity } from '../domain/diary-entry.repository';
import { InvalidPageReturnError } from '../domain/invalid-page-return.error';
import {
  MAX_REPLY_LENGTH,
  PAGE_RETURN_REPOSITORY,
  PageReturnRepository,
} from '../domain/page-return.repository';
import { parseCalendarDate, parseLocalToday } from './calendar-date';

export const MAX_RETURN_YEARS = 10;

export interface ScheduleReturnInput {
  userId: string;
  date: string;
  returnOn: string | null;
  onHardDay: boolean;
}

export interface WaitingPages {
  due: DiaryEntryEntity[];
  hardDay: DiaryEntryEntity | null;
}

@Injectable()
export class PageReturnsService {
  constructor(
    @Inject(PAGE_RETURN_REPOSITORY) private readonly pageReturnRepository: PageReturnRepository,
  ) {}

  async schedule(input: ScheduleReturnInput): Promise<DiaryEntryEntity> {
    const entryDate = parseCalendarDate(input.date);
    const returnOn = input.returnOn === null ? null : parseCalendarDate(input.returnOn);
    if (returnOn && input.onHardDay) {
      throw new InvalidPageReturnError('Choose either a day or a hard day, not both');
    }
    if (returnOn) assertReturnDay(entryDate, returnOn);

    return found(
      await this.pageReturnRepository.schedule(input.userId, entryDate, {
        returnOn,
        returnOnHardDay: input.onHardDay,
      }),
      input.date,
    );
  }

  async findWaiting(
    userId: string,
    todayKey: string,
    now: Date = new Date(),
  ): Promise<WaitingPages> {
    const today = parseLocalToday(todayKey, now);
    const [due, hardDay] = await Promise.all([
      this.pageReturnRepository.findDue(userId, today),
      this.pageReturnRepository.findForHardDay(userId, today),
    ]);
    return { due, hardDay };
  }

  async open(userId: string, date: string, now: Date = new Date()): Promise<DiaryEntryEntity> {
    return found(
      await this.pageReturnRepository.markReturned(userId, parseCalendarDate(date), now),
      date,
    );
  }

  async reply(
    userId: string,
    date: string,
    text: string,
    now: Date = new Date(),
  ): Promise<DiaryEntryEntity> {
    const entryDate = parseCalendarDate(date);
    const reply = text.trim();
    if (reply.length > MAX_REPLY_LENGTH) {
      throw new InvalidPageReturnError(`A reply can be up to ${MAX_REPLY_LENGTH} characters`);
    }
    return found(
      await this.pageReturnRepository.setReply(userId, entryDate, reply || null, now),
      date,
    );
  }
}

function assertReturnDay(entryDate: Date, returnOn: Date): void {
  const latest = new Date(entryDate);
  latest.setUTCFullYear(latest.getUTCFullYear() + MAX_RETURN_YEARS);
  if (returnOn <= entryDate || returnOn > latest) {
    throw new InvalidPageReturnError(
      `A page can return between a day and ${MAX_RETURN_YEARS} years after it was written`,
    );
  }
}

function found(entry: DiaryEntryEntity | null, date: string): DiaryEntryEntity {
  if (!entry) throw new DiaryEntryNotFoundError(date);
  return entry;
}

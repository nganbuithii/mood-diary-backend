import { DiaryEntryEntity } from './diary-entry.repository';

export const MAX_REPLY_LENGTH = 2000;

export interface PageReturnPlan {
  returnOn: Date | null;
  returnOnHardDay: boolean;
}

// Writes return null when the user has no live entry on that date.
export interface PageReturnRepository {
  /** Seals the page again: a page that already returned can be sent off once more. */
  schedule(userId: string, entryDate: Date, plan: PageReturnPlan): Promise<DiaryEntryEntity | null>;
  /** Unopened pages whose day has come, oldest first. */
  findDue(userId: string, today: Date): Promise<DiaryEntryEntity[]>;
  /** The unopened hard-day page that has waited longest, written before `today`. */
  findForHardDay(userId: string, today: Date): Promise<DiaryEntryEntity | null>;
  /** Keeps the first `returnedAt` when the page was opened before. */
  markReturned(userId: string, entryDate: Date, at: Date): Promise<DiaryEntryEntity | null>;
  setReply(
    userId: string,
    entryDate: Date,
    reply: string | null,
    at: Date,
  ): Promise<DiaryEntryEntity | null>;
}

export const PAGE_RETURN_REPOSITORY = Symbol('PAGE_RETURN_REPOSITORY');

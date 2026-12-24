import { DiaryEntryNotFoundError } from '../domain/diary-entry-not-found.error';
import { DiaryEntryEntity } from '../domain/diary-entry.repository';
import { InvalidPageReturnError } from '../domain/invalid-page-return.error';
import { LocalDateOutOfRangeError } from '../domain/local-date-out-of-range.error';
import {
  MAX_REPLY_LENGTH,
  PageReturnPlan,
  PageReturnRepository,
} from '../domain/page-return.repository';
import { PageReturnsService } from './page-returns.service';

const NOW = new Date('2026-12-24T03:00:00.000Z');
const TODAY = '2026-12-24';
const toDate = (date: string) => new Date(`${date}T00:00:00.000Z`);

function buildEntry(date: string, overrides: Partial<DiaryEntryEntity> = {}): DiaryEntryEntity {
  return {
    id: date,
    userId: 'user-1',
    mood: 'HAPPY',
    note: null,
    photoUrls: [],
    songExternalId: null,
    songTitle: null,
    songArtist: null,
    songArtworkUrl: null,
    songPreviewUrl: null,
    isFavorite: false,
    returnOn: null,
    returnOnHardDay: false,
    returnedAt: null,
    reply: null,
    repliedAt: null,
    deletedAt: null,
    entryDate: toDate(date),
    createdAt: toDate(date),
    updatedAt: toDate(date),
    ...overrides,
  };
}

class InMemoryPageReturnRepository implements PageReturnRepository {
  constructor(public entries: DiaryEntryEntity[]) {}

  schedule(userId: string, entryDate: Date, plan: PageReturnPlan) {
    return this.update(userId, entryDate, () => ({ ...plan, returnedAt: null }));
  }

  findDue(userId: string, today: Date) {
    return Promise.resolve(
      this.entries.filter(
        (e) => e.userId === userId && e.returnOn && e.returnOn <= today && !e.returnedAt,
      ),
    );
  }

  findForHardDay(userId: string, today: Date) {
    const waiting = this.entries
      .filter(
        (e) => e.userId === userId && e.returnOnHardDay && e.entryDate < today && !e.returnedAt,
      )
      .sort((a, b) => a.entryDate.getTime() - b.entryDate.getTime());
    return Promise.resolve(waiting[0] ?? null);
  }

  markReturned(userId: string, entryDate: Date, at: Date) {
    return this.update(userId, entryDate, (e) => ({ returnedAt: e.returnedAt ?? at }));
  }

  setReply(userId: string, entryDate: Date, reply: string | null, at: Date) {
    return this.update(userId, entryDate, () => ({ reply, repliedAt: reply === null ? null : at }));
  }

  private update(
    userId: string,
    entryDate: Date,
    change: (e: DiaryEntryEntity) => Partial<DiaryEntryEntity>,
  ) {
    const index = this.entries.findIndex(
      (e) => e.userId === userId && e.entryDate.getTime() === entryDate.getTime(),
    );
    if (index === -1) return Promise.resolve(null);
    this.entries[index] = { ...this.entries[index], ...change(this.entries[index]) };
    return Promise.resolve(this.entries[index]);
  }
}

const setup = (...entries: DiaryEntryEntity[]) =>
  new PageReturnsService(new InMemoryPageReturnRepository(entries));
const schedule = (returnOn: string | null, onHardDay = false) => ({
  userId: 'user-1',
  date: TODAY,
  returnOn,
  onHardDay,
});

describe('PageReturnsService', () => {
  it('brings a page back on its day, and not before', async () => {
    const service = setup(buildEntry(TODAY));
    await service.schedule(schedule('2027-01-24'));

    const dayBefore = await service.findWaiting(
      'user-1',
      '2027-01-23',
      new Date('2027-01-23T03:00:00.000Z'),
    );
    const onTheDay = await service.findWaiting(
      'user-1',
      '2027-01-24',
      new Date('2027-01-24T03:00:00.000Z'),
    );

    expect(dayBefore.due).toEqual([]);
    expect(onTheDay.due.map((entry) => entry.id)).toEqual([TODAY]);
  });

  it('offers the hard-day page that waited longest, never the one written today', async () => {
    const service = setup(
      buildEntry(TODAY, { returnOnHardDay: true }),
      buildEntry('2026-10-02', { returnOnHardDay: true }),
      buildEntry('2026-08-01', { returnOnHardDay: true }),
    );

    expect((await service.findWaiting('user-1', TODAY, NOW)).hardDay?.id).toBe('2026-08-01');
    expect(
      (await setup(buildEntry(TODAY, { returnOnHardDay: true })).findWaiting('user-1', TODAY, NOW))
        .hardDay,
    ).toBeNull();
  });

  it('stops offering a page once it was opened, until it is sealed again', async () => {
    const service = setup(buildEntry('2026-08-01', { returnOnHardDay: true }));

    const opened = await service.open('user-1', '2026-08-01', NOW);
    expect(opened.returnedAt).toEqual(NOW);
    expect((await service.findWaiting('user-1', TODAY, NOW)).hardDay).toBeNull();

    await service.schedule({
      userId: 'user-1',
      date: '2026-08-01',
      returnOn: null,
      onHardDay: true,
    });
    expect((await service.findWaiting('user-1', TODAY, NOW)).hardDay?.id).toBe('2026-08-01');
  });

  it('changes its mind: a new choice replaces the old one', async () => {
    const service = setup(buildEntry(TODAY));
    await service.schedule(schedule('2027-01-24'));

    const kept = await service.schedule(schedule(null));

    expect(kept).toMatchObject({ returnOn: null, returnOnHardDay: false });
  });

  it.each([TODAY, '2026-12-01', '2036-12-25'])('rejects a return on %s', async (returnOn) => {
    await expect(setup(buildEntry(TODAY)).schedule(schedule(returnOn))).rejects.toBeInstanceOf(
      InvalidPageReturnError,
    );
  });

  it('rejects a day and a hard day at once', async () => {
    await expect(
      setup(buildEntry(TODAY)).schedule(schedule('2027-01-24', true)),
    ).rejects.toBeInstanceOf(InvalidPageReturnError);
  });

  it('keeps a trimmed reply, and an empty one removes it', async () => {
    const service = setup(buildEntry('2026-08-01'));

    expect(
      await service.reply('user-1', '2026-08-01', '  It turned out fine. ', NOW),
    ).toMatchObject({
      reply: 'It turned out fine.',
      repliedAt: NOW,
    });
    expect(await service.reply('user-1', '2026-08-01', '  ', NOW)).toMatchObject({
      reply: null,
      repliedAt: null,
    });
  });

  it('rejects a reply that is too long', async () => {
    await expect(
      setup(buildEntry('2026-08-01')).reply(
        'user-1',
        '2026-08-01',
        'a'.repeat(MAX_REPLY_LENGTH + 1),
        NOW,
      ),
    ).rejects.toBeInstanceOf(InvalidPageReturnError);
  });

  it("never touches another user's page", async () => {
    const service = setup(buildEntry('2026-08-01', { userId: 'user-2', returnOnHardDay: true }));

    await expect(service.open('user-1', '2026-08-01', NOW)).rejects.toBeInstanceOf(
      DiaryEntryNotFoundError,
    );
    await expect(service.reply('user-1', '2026-08-01', 'hi', NOW)).rejects.toBeInstanceOf(
      DiaryEntryNotFoundError,
    );
    expect((await service.findWaiting('user-1', TODAY, NOW)).hardDay).toBeNull();
  });

  it("only answers for the user's local today", async () => {
    await expect(setup().findWaiting('user-1', '2027-12-24', NOW)).rejects.toBeInstanceOf(
      LocalDateOutOfRangeError,
    );
  });
});

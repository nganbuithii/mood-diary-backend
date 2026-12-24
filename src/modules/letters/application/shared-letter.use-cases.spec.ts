import { CancelSentLetterUseCase } from './cancel-sent-letter.use-case';
import { LetterLockedError } from '../domain/letter-locked.error';
import { LetterNotFoundError } from '../domain/letter-not-found.error';
import { LetterSealedError } from '../domain/letter-sealed.error';
import { emailHash } from '../domain/outgoing-letter.repository';
import { OpenSharedLetterUseCase, StopLettersToRecipientUseCase, ViewSharedLetterUseCase } from './shared-letter.use-cases';
import { toSongSnapshot } from '../../songs/domain/song-snapshot';
import { SUNFLOWER } from './testing/fake-song-catalog';
import { InMemoryOutgoingLetterRepository, TOKEN, buildOutgoingLetter } from './testing/in-memory-outgoing-letter.repository';

const DELIVER_AT = new Date('2026-12-01T01:00:00.000Z');
const BEFORE = new Date('2026-11-01T01:00:00.000Z');
const AFTER = new Date('2026-12-01T09:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;

describe('letters shared through a link', () => {
  it('shows the envelope before the day, but not the words', async () => {
    const repository = new InMemoryOutgoingLetterRepository([buildOutgoingLetter({ deliverAt: DELIVER_AT, postedFrom: 'Hà Nội' })]);

    const view = await new ViewSharedLetterUseCase(repository).execute(TOKEN, BEFORE);

    expect(view).toMatchObject({ senderName: 'Ngan', recipientName: 'Linh', status: 'sealed', postedFrom: 'Hà Nội' });
    expect(JSON.stringify(view)).not.toContain('birthday');
  });

  it('keeps the letter sealed until its day, then opens it and remembers the first time', async () => {
    const repository = new InMemoryOutgoingLetterRepository([buildOutgoingLetter({ deliverAt: DELIVER_AT })]);
    const open = new OpenSharedLetterUseCase(repository);

    await expect(open.execute(TOKEN, BEFORE)).rejects.toThrow(LetterSealedError);
    await expect(open.execute(TOKEN, AFTER)).resolves.toMatchObject({ body: 'Dear Linh, happy birthday.', openedAt: AFTER });
    await expect(open.execute(TOKEN, new Date(AFTER.getTime() + HOUR_MS))).resolves.toMatchObject({ openedAt: AFTER });
  });

  it('keeps the song hidden until the letter is opened', async () => {
    const letter = buildOutgoingLetter({ deliverAt: DELIVER_AT, ...toSongSnapshot(SUNFLOWER) });
    const repository = new InMemoryOutgoingLetterRepository([letter]);

    expect(JSON.stringify(await new ViewSharedLetterUseCase(repository).execute(TOKEN, BEFORE))).not.toContain('Sunflower');
    await expect(new OpenSharedLetterUseCase(repository).execute(TOKEN, AFTER)).resolves.toMatchObject({ song: SUNFLOWER });
  });

  it('never tells the recipient who sent an anonymous letter, sealed or opened', async () => {
    const repository = new InMemoryOutgoingLetterRepository([buildOutgoingLetter({ deliverAt: DELIVER_AT, isAnonymous: true })]);

    const sealed = await new ViewSharedLetterUseCase(repository).execute(TOKEN, BEFORE);
    const opened = await new OpenSharedLetterUseCase(repository).execute(TOKEN, AFTER);

    expect([sealed.senderName, opened.senderName]).toEqual([null, null]);
    expect(JSON.stringify([sealed, opened])).not.toMatch(/ngan|user-1/i);
  });

  it('treats a malformed or unknown link as missing', async () => {
    const view = new ViewSharedLetterUseCase(new InMemoryOutgoingLetterRepository([buildOutgoingLetter()]));
    await expect(view.execute('not-a-token')).rejects.toThrow(LetterNotFoundError);
    await expect(view.execute('B'.repeat(43))).rejects.toThrow(LetterNotFoundError);
  });

  it('lets the recipient stop all future letters to their address', async () => {
    const repository = new InMemoryOutgoingLetterRepository([buildOutgoingLetter()]);

    await new StopLettersToRecipientUseCase(repository).execute(TOKEN);

    expect(repository.optedOut.has(emailHash('LINH@test.dev'))).toBe(true);
  });
});

describe('CancelSentLetterUseCase', () => {
  it('lets the sender cancel until a day before it arrives', async () => {
    const repository = new InMemoryOutgoingLetterRepository([buildOutgoingLetter({ deliverAt: DELIVER_AT })]);

    await new CancelSentLetterUseCase(repository).execute('user-1', 'sent-a', new Date(DELIVER_AT.getTime() - 25 * HOUR_MS));

    expect(repository.letters).toEqual([]);
  });

  it('locks the letter in its last 24 hours and after it arrives', async () => {
    const repository = new InMemoryOutgoingLetterRepository([buildOutgoingLetter({ deliverAt: DELIVER_AT })]);
    const cancel = new CancelSentLetterUseCase(repository);

    await expect(cancel.execute('user-1', 'sent-a', new Date(DELIVER_AT.getTime() - 23 * HOUR_MS))).rejects.toThrow(
      LetterLockedError,
    );
    await expect(cancel.execute('user-1', 'sent-a', AFTER)).rejects.toThrow(LetterLockedError);
    expect(repository.letters).toHaveLength(1);
  });

  it("does not let anyone cancel someone else's letter", async () => {
    const repository = new InMemoryOutgoingLetterRepository([buildOutgoingLetter({ deliverAt: DELIVER_AT })]);
    await expect(new CancelSentLetterUseCase(repository).execute('user-2', 'sent-a', BEFORE)).rejects.toThrow(
      LetterNotFoundError,
    );
  });
});

import { ConfigService } from '@nestjs/config';
import { InvalidLetterError } from '../domain/invalid-letter.error';
import { LetterLimitReachedError } from '../domain/letter-limit-reached.error';
import { MAX_OUTGOING_LETTERS_PER_DAY, emailHash } from '../domain/outgoing-letter.repository';
import { RecipientUnreachableError } from '../domain/recipient-unreachable.error';
import { OutgoingLetterMailer } from './outgoing-letter-mailer';
import { SendLetterToSomeoneUseCase } from './send-letter-to-someone.use-case';
import { fromSongSnapshot } from '../../songs/domain/song-snapshot';
import { SongNotFoundError } from '../../songs/domain/song-not-found.error';
import { FakeLetterMailSender } from './testing/fake-letter-mail-sender';
import { FakeSongCatalog, SUNFLOWER } from './testing/fake-song-catalog';
import { InMemoryOutgoingLetterRepository, buildOutgoingLetter } from './testing/in-memory-outgoing-letter.repository';

const NOW = new Date('2026-12-22T10:00:00.000Z');
const IN_A_MONTH = new Date('2027-01-22T01:00:00.000Z');
const config = { get: (_key: string, fallback?: string) => fallback } as unknown as ConfigService;

function setup(repository = new InMemoryOutgoingLetterRepository()) {
  const mailSender = new FakeLetterMailSender();
  const mailer = new OutgoingLetterMailer(repository, mailSender, config);
  return { repository, mailSender, useCase: new SendLetterToSomeoneUseCase(repository, mailer, new FakeSongCatalog()) };
}

const input = {
  senderId: 'user-1',
  recipientEmail: '  Linh@Test.dev ',
  recipientName: ' Linh ',
  body: '  Dear Linh, happy birthday.  ',
  deliverAt: IN_A_MONTH,
};

describe('SendLetterToSomeoneUseCase', () => {
  it('seals the letter and emails a notice with a private link, never the words', async () => {
    const { repository, mailSender, useCase } = setup();

    const letter = await useCase.execute(input, NOW);

    expect(letter).toMatchObject({ recipientEmail: 'linh@test.dev', recipientName: 'Linh', body: 'Dear Linh, happy birthday.' });
    expect(letter.accessToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(mailSender.notices).toEqual([
      {
        to: 'linh@test.dev',
        senderName: 'Ngan',
        recipientName: 'Linh',
        opensIn: 'in 31 days',
        openLink: `http://localhost:3000/l/${letter.accessToken}`,
        stopLink: `http://localhost:3000/l/${letter.accessToken}/stop`,
      },
    ]);
    expect(JSON.stringify(mailSender.notices)).not.toContain('birthday');
    expect(repository.letters[0].noticeSentAt).toEqual(NOW);
  });

  it("keeps an anonymous sender's name and address out of the notice, but remembers who sent it", async () => {
    const { repository, mailSender, useCase } = setup();

    await useCase.execute({ ...input, isAnonymous: true }, NOW);

    expect(mailSender.notices).toMatchObject([{ to: 'linh@test.dev', senderName: null }]);
    expect(JSON.stringify(mailSender.notices)).not.toMatch(/ngan/i);
    expect(repository.letters[0]).toMatchObject({ senderId: 'user-1', isAnonymous: true });
  });

  it('puts the chosen place on the postmark', async () => {
    const { useCase } = setup();

    await expect(useCase.execute({ ...input, postedFrom: 'Thừa Thiên Huế' }, NOW)).resolves.toMatchObject({
      postedFrom: 'Thừa Thiên Huế',
    });
  });

  it('sends a song along, without naming it in the notice', async () => {
    const { mailSender, useCase } = setup();

    const letter = await useCase.execute({ ...input, songId: SUNFLOWER.id }, NOW);

    expect(fromSongSnapshot(letter)).toEqual(SUNFLOWER);
    expect(JSON.stringify(mailSender.notices)).not.toContain('Sunflower');
  });

  it('refuses an unknown song before sealing or emailing anything', async () => {
    const { repository, mailSender, useCase } = setup();

    await expect(useCase.execute({ ...input, songId: '404' }, NOW)).rejects.toThrow(SongNotFoundError);
    expect(repository.letters).toEqual([]);
    expect(mailSender.notices).toEqual([]);
  });

  it('still seals the letter when the notice email fails, leaving it for the hourly job', async () => {
    const { repository, mailSender, useCase } = setup();
    mailSender.failing = true;

    await useCase.execute(input, NOW);

    expect(repository.letters[0]).toMatchObject({ noticeSentAt: null, noticeAttempts: 1 });
  });

  it('refuses letters addressed to the sender, who should write to future them instead', async () => {
    const { useCase } = setup();
    await expect(useCase.execute({ ...input, recipientEmail: 'NGAN@test.dev' }, NOW)).rejects.toThrow(InvalidLetterError);
  });

  it('refuses addresses that asked to stop receiving letters', async () => {
    const repository = new InMemoryOutgoingLetterRepository();
    repository.optedOut.add(emailHash('linh@test.dev'));
    const { useCase } = setup(repository);

    await expect(useCase.execute(input, NOW)).rejects.toThrow(RecipientUnreachableError);
  });

  it('allows only a few letters to other people per day', async () => {
    const recent = Array.from({ length: MAX_OUTGOING_LETTERS_PER_DAY }, (_, index) =>
      buildOutgoingLetter({ id: `sent-${index}`, accessToken: `${index}`, createdAt: new Date(NOW.getTime() - 60_000) }),
    );
    const { useCase } = setup(new InMemoryOutgoingLetterRepository(recent));

    await expect(useCase.execute(input, NOW)).rejects.toThrow(LetterLimitReachedError);
  });

  it('applies the same body and date rules as letters to yourself', async () => {
    const { useCase } = setup();
    await expect(useCase.execute({ ...input, body: '   ' }, NOW)).rejects.toThrow(InvalidLetterError);
    await expect(useCase.execute({ ...input, deliverAt: new Date(NOW.getTime() + 60_000) }, NOW)).rejects.toThrow(
      InvalidLetterError,
    );
  });
});

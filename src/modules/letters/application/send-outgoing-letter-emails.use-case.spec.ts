import { ConfigService } from '@nestjs/config';
import { emailHash } from '../domain/outgoing-letter.repository';
import { OutgoingLetterMailer } from './outgoing-letter-mailer';
import { SendOutgoingLetterEmailsUseCase } from './send-outgoing-letter-emails.use-case';
import { FakeLetterMailSender } from './testing/fake-letter-mail-sender';
import { InMemoryOutgoingLetterRepository, buildOutgoingLetter } from './testing/in-memory-outgoing-letter.repository';

const NOW = new Date('2026-12-01T10:05:00.000Z');
const config = { get: (_key: string, fallback?: string) => fallback } as unknown as ConfigService;

function setup(letters: ReturnType<typeof buildOutgoingLetter>[]) {
  const repository = new InMemoryOutgoingLetterRepository(letters);
  const mailSender = new FakeLetterMailSender();
  const useCase = new SendOutgoingLetterEmailsUseCase(repository, new OutgoingLetterMailer(repository, mailSender, config));
  return { repository, mailSender, useCase };
}

describe('SendOutgoingLetterEmailsUseCase', () => {
  it('sends notices still owed and arrival emails for letters that are due, once each', async () => {
    const { mailSender, useCase } = setup([
      buildOutgoingLetter({ id: 'waiting', accessToken: 'w', deliverAt: new Date('2027-01-01T01:00:00.000Z') }),
      buildOutgoingLetter({ id: 'due', accessToken: 'd', deliverAt: new Date('2026-12-01T01:00:00.000Z'), noticeSentAt: NOW }),
    ]);

    await expect(useCase.execute(NOW)).resolves.toEqual({ sent: 2, skipped: 0, failed: 0 });
    await expect(useCase.execute(NOW)).resolves.toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(mailSender.notices.map((email) => email.openLink)).toEqual(['http://localhost:3000/l/w']);
    expect(mailSender.arrivals.map((email) => email.openLink)).toEqual(['http://localhost:3000/l/d']);
  });

  it('keeps anonymous senders out of both emails sent by the job', async () => {
    const { mailSender, useCase } = setup([
      buildOutgoingLetter({ id: 'waiting', isAnonymous: true, deliverAt: new Date('2027-01-01T01:00:00.000Z') }),
      buildOutgoingLetter({ id: 'due', isAnonymous: true, deliverAt: new Date('2026-12-01T01:00:00.000Z') }),
    ]);

    await useCase.execute(NOW);

    expect([...mailSender.notices, ...mailSender.arrivals]).toHaveLength(2);
    expect(JSON.stringify([mailSender.notices, mailSender.arrivals])).not.toMatch(/ngan/i);
  });

  it('skips a notice whose day has already come, since the arrival email covers it', async () => {
    const { mailSender, useCase } = setup([buildOutgoingLetter({ deliverAt: new Date('2026-12-01T01:00:00.000Z') })]);

    await useCase.execute(NOW);

    expect(mailSender.notices).toEqual([]);
    expect(mailSender.arrivals).toHaveLength(1);
  });

  it('never emails an address that opted out, and does not retry it', async () => {
    const { repository, mailSender, useCase } = setup([buildOutgoingLetter({ deliverAt: new Date('2026-12-01T01:00:00.000Z') })]);
    repository.optedOut.add(emailHash('linh@test.dev'));

    await expect(useCase.execute(NOW)).resolves.toEqual({ sent: 0, skipped: 1, failed: 0 });
    await expect(useCase.execute(NOW)).resolves.toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(mailSender.arrivals).toEqual([]);
  });

  it('does not email about a letter the recipient already opened', async () => {
    const { mailSender, useCase } = setup([
      buildOutgoingLetter({ deliverAt: new Date('2026-12-01T01:00:00.000Z'), openedAt: new Date('2026-12-01T08:00:00.000Z') }),
    ]);

    await useCase.execute(NOW);

    expect(mailSender.arrivals).toEqual([]);
  });
});

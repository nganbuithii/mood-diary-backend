import { NotFoundException } from '@nestjs/common';
import { PurgeDeletedEntriesScheduler } from '../modules/diaries/infrastructure/purge-deleted-entries.scheduler';
import { SendLetterEmailsScheduler } from '../modules/letters/infrastructure/send-letter-emails.scheduler';
import { SendDailyRemindersScheduler } from '../modules/reminders/infrastructure/send-daily-reminders.scheduler';
import { JOB_NAMES, JobName, JobsController } from './jobs.controller';

class FakeJob {
  runs = 0;

  run(): Promise<void> {
    this.runs++;
    return Promise.resolve();
  }
}

describe('JobsController', () => {
  function setup() {
    const jobs: Record<JobName, FakeJob> = {
      'send-daily-reminders': new FakeJob(),
      'send-letter-ready-emails': new FakeJob(),
      'purge-deleted-diary-entries': new FakeJob(),
    };
    const controller = new JobsController(
      jobs['send-daily-reminders'] as unknown as SendDailyRemindersScheduler,
      jobs['send-letter-ready-emails'] as unknown as SendLetterEmailsScheduler,
      jobs['purge-deleted-diary-entries'] as unknown as PurgeDeletedEntriesScheduler,
    );
    return { controller, jobs };
  }

  it.each(JOB_NAMES)('runs only the %s job', async (job) => {
    const { controller, jobs } = setup();

    await controller.run({ job });

    for (const name of JOB_NAMES) {
      expect(jobs[name].runs).toBe(name === job ? 1 : 0);
    }
  });

  it('refuses requests that came through API Gateway', async () => {
    const { controller, jobs } = setup();

    await expect(controller.run({ job: 'send-daily-reminders' }, '{"stage":"$default"}')).rejects.toThrow(
      NotFoundException,
    );
    expect(jobs['send-daily-reminders'].runs).toBe(0);
  });
});

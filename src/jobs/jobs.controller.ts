import { Body, Controller, Headers, HttpCode, HttpStatus, NotFoundException, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { PurgeDeletedEntriesScheduler } from '../modules/diaries/infrastructure/purge-deleted-entries.scheduler';
import { SendLetterEmailsScheduler } from '../modules/letters/infrastructure/send-letter-emails.scheduler';
import { SendDailyRemindersScheduler } from '../modules/reminders/infrastructure/send-daily-reminders.scheduler';

export const JOB_NAMES = ['send-daily-reminders', 'send-letter-ready-emails', 'purge-deleted-diary-entries'] as const;
export type JobName = (typeof JOB_NAMES)[number];

export class RunJobDto {
  @IsIn(JOB_NAMES)
  job: JobName;
}

@ApiExcludeController()
@Controller('internal/jobs')
export class JobsController {
  private readonly jobs: Record<JobName, { run(): Promise<void> }>;

  constructor(
    sendDailyReminders: SendDailyRemindersScheduler,
    sendLetterEmails: SendLetterEmailsScheduler,
    purgeDeletedEntries: PurgeDeletedEntriesScheduler,
  ) {
    this.jobs = {
      'send-daily-reminders': sendDailyReminders,
      'send-letter-ready-emails': sendLetterEmails,
      'purge-deleted-diary-entries': purgeDeletedEntries,
    };
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  async run(
    @Body() dto: RunJobDto,
    @Headers('x-amzn-request-context') apiGatewayContext?: string,
  ): Promise<void> {
    if (apiGatewayContext) {
      throw new NotFoundException();
    }
    await this.jobs[dto.job].run();
  }
}

import { Module } from '@nestjs/common';
import { DiariesModule } from '../modules/diaries/diaries.module';
import { LettersModule } from '../modules/letters/letters.module';
import { RemindersModule } from '../modules/reminders/reminders.module';
import { JobsController } from './jobs.controller';

@Module({
  imports: [DiariesModule, LettersModule, RemindersModule],
  controllers: [JobsController],
})
export class JobsModule {}

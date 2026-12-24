import { Module } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { SongsModule } from '../songs/songs.module';
import { CancelSentLetterUseCase } from './application/cancel-sent-letter.use-case';
import { CreateLetterUseCase } from './application/create-letter.use-case';
import { DeleteLetterUseCase } from './application/delete-letter.use-case';
import { ListLettersUseCase } from './application/list-letters.use-case';
import { ListSentLettersUseCase } from './application/list-sent-letters.use-case';
import { OpenLetterUseCase } from './application/open-letter.use-case';
import { OutgoingLetterMailer } from './application/outgoing-letter-mailer';
import { SendDueLetterEmailsUseCase } from './application/send-due-letter-emails.use-case';
import { SendLetterToSomeoneUseCase } from './application/send-letter-to-someone.use-case';
import { SendOutgoingLetterEmailsUseCase } from './application/send-outgoing-letter-emails.use-case';
import {
  OpenSharedLetterUseCase,
  StopLettersToRecipientUseCase,
  ViewSharedLetterUseCase,
} from './application/shared-letter.use-cases';
import { FUTURE_LETTER_REPOSITORY } from './domain/future-letter.repository';
import { OUTGOING_LETTER_REPOSITORY } from './domain/outgoing-letter.repository';
import { PrismaFutureLetterRepository } from './infrastructure/prisma-future-letter.repository';
import { PrismaOutgoingLetterRepository } from './infrastructure/prisma-outgoing-letter.repository';
import { SendLetterEmailsScheduler } from './infrastructure/send-letter-emails.scheduler';
import { LettersController } from './presentation/letters.controller';
import { SentLettersController } from './presentation/sent-letters.controller';
import { SharedLettersController } from './presentation/shared-letters.controller';

@Module({
  imports: [AuthModule, MailModule, SongsModule],
  controllers: [LettersController, SentLettersController, SharedLettersController],
  providers: [
    CreateLetterUseCase,
    ListLettersUseCase,
    OpenLetterUseCase,
    DeleteLetterUseCase,
    SendDueLetterEmailsUseCase,
    OutgoingLetterMailer,
    SendLetterToSomeoneUseCase,
    ListSentLettersUseCase,
    CancelSentLetterUseCase,
    ViewSharedLetterUseCase,
    OpenSharedLetterUseCase,
    StopLettersToRecipientUseCase,
    SendOutgoingLetterEmailsUseCase,
    SendLetterEmailsScheduler,
    ThrottlerGuard,
    { provide: FUTURE_LETTER_REPOSITORY, useClass: PrismaFutureLetterRepository },
    { provide: OUTGOING_LETTER_REPOSITORY, useClass: PrismaOutgoingLetterRepository },
  ],
  exports: [SendLetterEmailsScheduler],
})
export class LettersModule {}

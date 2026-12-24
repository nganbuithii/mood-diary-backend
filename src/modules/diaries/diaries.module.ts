import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SongsModule } from '../songs/songs.module';
import { DeleteDiaryEntryUseCase } from './application/delete-diary-entry.use-case';
import { DiariesService } from './application/diaries.service';
import { GetDailyMemoryUseCase } from './application/get-daily-memory.use-case';
import { GetDiaryFeedUseCase } from './application/get-diary-feed.use-case';
import { GetMoodStatsUseCase } from './application/get-mood-stats.use-case';
import { GetStreakUseCase } from './application/get-streak.use-case';
import { PageReturnsService } from './application/page-returns.service';
import { PurgeDeletedEntriesUseCase } from './application/purge-deleted-entries.use-case';
import { SetDiaryFavoriteUseCase } from './application/set-diary-favorite.use-case';
import { DIARY_ENTRY_REPOSITORY } from './domain/diary-entry.repository';
import { DIARY_PHOTO_STORAGE } from './domain/diary-photo-storage';
import { PAGE_RETURN_REPOSITORY } from './domain/page-return.repository';
import { CloudinaryDiaryPhotoStorage } from './infrastructure/cloudinary-diary-photo-storage';
import { PrismaDiaryEntryRepository } from './infrastructure/prisma-diary-entry.repository';
import { PrismaPageReturnRepository } from './infrastructure/prisma-page-return.repository';
import { PurgeDeletedEntriesScheduler } from './infrastructure/purge-deleted-entries.scheduler';
import { DiariesController } from './presentation/diaries.controller';

@Module({
  imports: [AuthModule, SongsModule],
  controllers: [DiariesController],
  providers: [
    DiariesService,
    GetDailyMemoryUseCase,
    GetStreakUseCase,
    GetDiaryFeedUseCase,
    GetMoodStatsUseCase,
    SetDiaryFavoriteUseCase,
    DeleteDiaryEntryUseCase,
    PageReturnsService,
    PurgeDeletedEntriesUseCase,
    PurgeDeletedEntriesScheduler,
    { provide: DIARY_ENTRY_REPOSITORY, useClass: PrismaDiaryEntryRepository },
    { provide: PAGE_RETURN_REPOSITORY, useClass: PrismaPageReturnRepository },
    { provide: DIARY_PHOTO_STORAGE, useClass: CloudinaryDiaryPhotoStorage },
  ],
  exports: [PurgeDeletedEntriesScheduler],
})
export class DiariesModule {}

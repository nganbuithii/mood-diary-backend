import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './config/env.schema';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { DiariesModule } from './modules/diaries/diaries.module';
import { LettersModule } from './modules/letters/letters.module';
import { SongsModule } from './modules/songs/songs.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { AchievementsModule } from './modules/achievements/achievements.module';
import { JobsModule } from './jobs/jobs.module';

const schedulerEnabled = process.env.SCHEDULER_ENABLED !== 'false';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ScheduleModule.forRoot({ cronJobs: schedulerEnabled }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 60 }],
      getTracker: (req: { user?: { sub?: string }; ip?: string }) =>
        req.user?.sub ? `user:${req.user.sub}` : `ip:${req.ip}`,
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsersModule,
    DiariesModule,
    LettersModule,
    SongsModule,
    RemindersModule,
    AchievementsModule,
    ...(schedulerEnabled ? [] : [JobsModule]),
  ],
})
export class AppModule {}

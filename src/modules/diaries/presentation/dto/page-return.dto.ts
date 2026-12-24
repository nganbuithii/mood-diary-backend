import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { WaitingPages } from '../../application/page-returns.service';
import { DIARY_MOODS, DiaryEntryEntity, DiaryMood } from '../../domain/diary-entry.repository';
import { MAX_REPLY_LENGTH } from '../../domain/page-return.repository';
import { toDateKey } from './diary-entry-response.dto';

export class SchedulePageReturnDto {
  @ApiProperty({ example: '2027-01-24', required: false, nullable: true, type: String, description: 'Local day the page returns' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'returnOn must be in YYYY-MM-DD format' })
  returnOn?: string | null;

  @ApiProperty({ example: false, description: 'true to wait for a hard day instead. With neither, the page is just kept.' })
  @IsBoolean()
  onHardDay: boolean;
}

export class ReplyToPageDto {
  @ApiProperty({ example: 'It turned out fine.', maxLength: MAX_REPLY_LENGTH, description: 'Empty removes the reply' })
  @IsString()
  @MaxLength(MAX_REPLY_LENGTH * 2)
  reply: string;
}

/** The envelope only: the words stay sealed until the page is opened. */
export class WaitingPageDto {
  @ApiProperty({ example: '2026-03-24' })
  date: string;

  @ApiProperty({ enum: DIARY_MOODS, example: 'SAD' })
  mood: DiaryMood;

  static fromEntity(entry: DiaryEntryEntity): WaitingPageDto {
    return Object.assign(new WaitingPageDto(), { date: toDateKey(entry.entryDate), mood: entry.mood });
  }
}

export class WaitingPagesResponseDto {
  @ApiProperty({ type: [WaitingPageDto] })
  due: WaitingPageDto[];

  @ApiProperty({ type: WaitingPageDto, nullable: true })
  hardDay: WaitingPageDto | null;

  static from(waiting: WaitingPages): WaitingPagesResponseDto {
    return Object.assign(new WaitingPagesResponseDto(), {
      due: waiting.due.map((entry) => WaitingPageDto.fromEntity(entry)),
      hardDay: waiting.hardDay && WaitingPageDto.fromEntity(waiting.hardDay),
    });
  }
}

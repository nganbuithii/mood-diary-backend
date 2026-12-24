import { ApiProperty } from '@nestjs/swagger';
import { MOODS, Mood } from '../../../../shared/mood';
import { SongResponseDto } from '../../../songs/presentation/dto/song-response.dto';
import { SentLetterSummary } from '../../application/list-sent-letters.use-case';
import { OpenedSharedLetter, SharedLetterView } from '../../application/shared-letter.use-cases';

export class SentLetterResponseDto {
  @ApiProperty({ example: 'b3f1c2a0-1234-4a5b-8c9d-0e1f2a3b4c5d' })
  id: string;

  @ApiProperty({ example: 'linh@example.com' })
  recipientEmail: string;

  @ApiProperty({ nullable: true, example: 'Linh' })
  recipientName: string | null;

  @ApiProperty({ example: false, description: "The recipient doesn't see the sender's name" })
  isAnonymous: boolean;

  @ApiProperty({ example: '2027-10-01T01:00:00.000Z' })
  deliverAt: Date;

  @ApiProperty({ example: '2026-10-01T09:30:00.000Z' })
  createdAt: Date;

  @ApiProperty({ enum: ['sealed', 'delivered', 'opened'], example: 'sealed' })
  status: SentLetterSummary['status'];

  @ApiProperty({ enum: MOODS, nullable: true, example: 'HAPPY' })
  moodAtWriting: Mood | null;

  @ApiProperty({ type: String, nullable: true, example: 'Lâm Đồng', description: 'Province on the postmark' })
  postedFrom: string | null;

  @ApiProperty({ example: '2027-09-30T01:00:00.000Z', description: 'Last moment the sender can still cancel it' })
  cancellableUntil: Date;

  static from(summary: SentLetterSummary): SentLetterResponseDto {
    return Object.assign(new SentLetterResponseDto(), summary);
  }
}

export class SharedLetterResponseDto {
  @ApiProperty({ type: String, nullable: true, example: 'Ngan', description: 'null when the sender stayed anonymous' })
  senderName: string | null;

  @ApiProperty({ nullable: true, example: 'Linh' })
  recipientName: string | null;

  @ApiProperty({ example: '2027-10-01T01:00:00.000Z' })
  deliverAt: Date;

  @ApiProperty({ example: '2026-10-01T09:30:00.000Z' })
  createdAt: Date;

  @ApiProperty({ enum: ['sealed', 'ready', 'opened'], example: 'sealed' })
  status: SharedLetterView['status'];

  @ApiProperty({ enum: MOODS, nullable: true, example: 'HAPPY' })
  moodAtWriting: Mood | null;

  @ApiProperty({ type: String, nullable: true, example: 'Lâm Đồng', description: 'Province on the postmark' })
  postedFrom: string | null;

  static from(view: SharedLetterView): SharedLetterResponseDto {
    return Object.assign(new SharedLetterResponseDto(), view);
  }
}

export class OpenedSharedLetterResponseDto extends SharedLetterResponseDto {
  @ApiProperty({ example: 'Dear Linh, happy birthday.' })
  body: string;

  @ApiProperty({ example: '2027-10-01T07:12:00.000Z' })
  openedAt: Date;

  @ApiProperty({ type: SongResponseDto, nullable: true })
  song: SongResponseDto | null;

  static from(letter: OpenedSharedLetter): OpenedSharedLetterResponseDto {
    return Object.assign(new OpenedSharedLetterResponseDto(), letter);
  }
}

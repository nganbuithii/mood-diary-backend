import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_RECIPIENT_NAME_LENGTH } from '../../domain/outgoing-letter.repository';
import { CreateLetterDto } from './create-letter.dto';

export class SendLetterToSomeoneDto extends CreateLetterDto {
  @ApiProperty({ example: 'linh@example.com' })
  @IsEmail({}, { message: 'recipientEmail must be an email address' })
  @MaxLength(254)
  recipientEmail: string;

  @ApiProperty({ required: false, maxLength: MAX_RECIPIENT_NAME_LENGTH, example: 'Linh' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_RECIPIENT_NAME_LENGTH * 2)
  recipientName?: string;

  @ApiProperty({ required: false, default: false, description: "Never shows the sender's name to the recipient" })
  @IsOptional()
  @IsBoolean()
  isAnonymous?: boolean;
}

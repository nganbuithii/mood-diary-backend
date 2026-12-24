import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AccessTokenPayload } from '../../auth/domain/token-issuer';
import { ACCESS_TOKEN_COOKIE } from '../../auth/infrastructure/auth-cookies';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/current-user.decorator';
import { CancelSentLetterUseCase } from '../application/cancel-sent-letter.use-case';
import { ListSentLettersUseCase, toSentLetterSummary } from '../application/list-sent-letters.use-case';
import { SendLetterToSomeoneUseCase } from '../application/send-letter-to-someone.use-case';
import { SentLetterResponseDto } from './dto/outgoing-letter-response.dto';
import { SendLetterToSomeoneDto } from './dto/send-letter-to-someone.dto';
import { toLetterHttpError } from './letter-http-errors';

@ApiTags('letters')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@UseGuards(JwtAuthGuard)
@Controller('sent-letters')
export class SentLettersController {
  constructor(
    private readonly sendLetterToSomeoneUseCase: SendLetterToSomeoneUseCase,
    private readonly listSentLettersUseCase: ListSentLettersUseCase,
    private readonly cancelSentLetterUseCase: CancelSentLetterUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ description: 'Letters the user sealed for other people, soonest first', type: [SentLetterResponseDto] })
  @ApiUnauthorizedResponse({ description: 'Missing/invalid access token' })
  async list(@CurrentUser() payload: AccessTokenPayload): Promise<SentLetterResponseDto[]> {
    const letters = await this.listSentLettersUseCase.execute(payload.sub);
    return letters.map((letter) => SentLetterResponseDto.from(letter));
  }

  @Post()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiCreatedResponse({ description: 'Letter sealed; the recipient is emailed that it is waiting', type: SentLetterResponseDto })
  @ApiBadRequestResponse({ description: 'Empty or too long, delivery date out of range, addressed to yourself, or unknown song' })
  @ApiBadGatewayResponse({ description: 'Song catalog is unavailable' })
  @ApiConflictResponse({ description: 'Daily or waiting limit reached' })
  @ApiUnprocessableEntityResponse({ description: 'The address asked not to receive letters' })
  @ApiUnauthorizedResponse({ description: 'Missing/invalid access token' })
  async send(@CurrentUser() payload: AccessTokenPayload, @Body() dto: SendLetterToSomeoneDto): Promise<SentLetterResponseDto> {
    try {
      const now = new Date();
      const letter = await this.sendLetterToSomeoneUseCase.execute(
        {
          senderId: payload.sub,
          recipientEmail: dto.recipientEmail,
          recipientName: dto.recipientName,
          isAnonymous: dto.isAnonymous,
          body: dto.body,
          deliverAt: new Date(dto.deliverAt),
          moodAtWriting: dto.moodAtWriting,
          postedFrom: dto.postedFrom,
          songId: dto.songId,
        },
        now,
      );
      return SentLetterResponseDto.from(toSentLetterSummary(letter, now));
    } catch (error) {
      throw toLetterHttpError(error);
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Letter cancelled; it will never arrive' })
  @ApiConflictResponse({ description: 'Less than a day before it arrives, or already delivered' })
  @ApiNotFoundResponse({ description: 'No such letter' })
  @ApiUnauthorizedResponse({ description: 'Missing/invalid access token' })
  async cancel(@CurrentUser() payload: AccessTokenPayload, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    try {
      await this.cancelSentLetterUseCase.execute(payload.sub, id);
    } catch (error) {
      throw toLetterHttpError(error);
    }
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AccessTokenPayload } from '../../auth/domain/token-issuer';
import { ACCESS_TOKEN_COOKIE } from '../../auth/infrastructure/auth-cookies';
import { JwtAuthGuard } from '../../auth/infrastructure/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/current-user.decorator';
import { CreateLetterUseCase } from '../application/create-letter.use-case';
import { DeleteLetterUseCase } from '../application/delete-letter.use-case';
import { ListLettersUseCase } from '../application/list-letters.use-case';
import { OpenLetterUseCase } from '../application/open-letter.use-case';
import { letterStatus } from '../domain/letter-status';
import { CreateLetterDto } from './dto/create-letter.dto';
import { LetterSummaryResponseDto, OpenedLetterResponseDto } from './dto/letter-response.dto';
import { toLetterHttpError } from './letter-http-errors';

@ApiTags('letters')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@UseGuards(JwtAuthGuard)
@Controller('letters')
export class LettersController {
  constructor(
    private readonly createLetterUseCase: CreateLetterUseCase,
    private readonly listLettersUseCase: ListLettersUseCase,
    private readonly openLetterUseCase: OpenLetterUseCase,
    private readonly deleteLetterUseCase: DeleteLetterUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ description: "The user's letters, soonest delivery first", type: [LetterSummaryResponseDto] })
  @ApiUnauthorizedResponse({ description: 'Missing/invalid access token' })
  async list(@CurrentUser() payload: AccessTokenPayload): Promise<LetterSummaryResponseDto[]> {
    const letters = await this.listLettersUseCase.execute(payload.sub);
    return letters.map((letter) => LetterSummaryResponseDto.from(letter));
  }

  @Post()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiCreatedResponse({ description: 'Letter sealed', type: LetterSummaryResponseDto })
  @ApiBadRequestResponse({ description: 'Empty or too long, delivery date out of range, or unknown song' })
  @ApiBadGatewayResponse({ description: 'Song catalog is unavailable' })
  @ApiConflictResponse({ description: 'Too many sealed letters waiting' })
  @ApiUnauthorizedResponse({ description: 'Missing/invalid access token' })
  async create(
    @CurrentUser() payload: AccessTokenPayload,
    @Body() dto: CreateLetterDto,
  ): Promise<LetterSummaryResponseDto> {
    try {
      const now = new Date();
      const letter = await this.createLetterUseCase.execute(
        {
          userId: payload.sub,
          body: dto.body,
          deliverAt: new Date(dto.deliverAt),
          moodAtWriting: dto.moodAtWriting,
          postedFrom: dto.postedFrom,
          songId: dto.songId,
        },
        now,
      );
      return LetterSummaryResponseDto.from({
        id: letter.id,
        deliverAt: letter.deliverAt,
        createdAt: letter.createdAt,
        status: letterStatus(letter, now),
        moodAtWriting: letter.moodAtWriting,
        postedFrom: letter.postedFrom,
        preview: null,
      });
    } catch (error) {
      throw toLetterHttpError(error);
    }
  }

  @Post(':id/open')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'The letter, now marked as opened', type: OpenedLetterResponseDto })
  @ApiForbiddenResponse({ description: 'Still sealed' })
  @ApiNotFoundResponse({ description: 'No such letter' })
  @ApiUnauthorizedResponse({ description: 'Missing/invalid access token' })
  async open(
    @CurrentUser() payload: AccessTokenPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OpenedLetterResponseDto> {
    try {
      return OpenedLetterResponseDto.from(await this.openLetterUseCase.execute(payload.sub, id));
    } catch (error) {
      throw toLetterHttpError(error);
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Letter deleted for good' })
  @ApiNotFoundResponse({ description: 'No such letter' })
  @ApiUnauthorizedResponse({ description: 'Missing/invalid access token' })
  async delete(@CurrentUser() payload: AccessTokenPayload, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    try {
      await this.deleteLetterUseCase.execute(payload.sub, id);
    } catch (error) {
      throw toLetterHttpError(error);
    }
  }
}

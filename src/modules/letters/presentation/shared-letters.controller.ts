import { Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiForbiddenResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  OpenSharedLetterUseCase,
  StopLettersToRecipientUseCase,
  ViewSharedLetterUseCase,
} from '../application/shared-letter.use-cases';
import { OpenedSharedLetterResponseDto, SharedLetterResponseDto } from './dto/outgoing-letter-response.dto';
import { toLetterHttpError } from './letter-http-errors';

// No login: the unguessable token in the emailed link is the recipient's key (ADR-007).
@ApiTags('letters')
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('shared-letters')
export class SharedLettersController {
  constructor(
    private readonly viewSharedLetterUseCase: ViewSharedLetterUseCase,
    private readonly openSharedLetterUseCase: OpenSharedLetterUseCase,
    private readonly stopLettersToRecipientUseCase: StopLettersToRecipientUseCase,
  ) {}

  @Get(':token')
  @ApiOkResponse({ description: 'The envelope: who it is from and when it opens, never the words', type: SharedLetterResponseDto })
  @ApiNotFoundResponse({ description: 'No such letter, or it was cancelled' })
  async view(@Param('token') token: string): Promise<SharedLetterResponseDto> {
    try {
      return SharedLetterResponseDto.from(await this.viewSharedLetterUseCase.execute(token));
    } catch (error) {
      throw toLetterHttpError(error);
    }
  }

  @Post(':token/open')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'The letter; the sender sees it as opened', type: OpenedSharedLetterResponseDto })
  @ApiForbiddenResponse({ description: 'Still sealed' })
  @ApiNotFoundResponse({ description: 'No such letter, or it was cancelled' })
  async open(@Param('token') token: string): Promise<OpenedSharedLetterResponseDto> {
    try {
      return OpenedSharedLetterResponseDto.from(await this.openSharedLetterUseCase.execute(token));
    } catch (error) {
      throw toLetterHttpError(error);
    }
  }

  @Post(':token/stop')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'This address will get no more letters or letter emails' })
  @ApiNotFoundResponse({ description: 'No such letter, or it was cancelled' })
  async stop(@Param('token') token: string): Promise<void> {
    try {
      await this.stopLettersToRecipientUseCase.execute(token);
    } catch (error) {
      throw toLetterHttpError(error);
    }
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InvalidLetterError } from '../domain/invalid-letter.error';
import { LetterLimitReachedError } from '../domain/letter-limit-reached.error';
import { LetterLockedError } from '../domain/letter-locked.error';
import { LetterNotFoundError } from '../domain/letter-not-found.error';
import { LetterSealedError } from '../domain/letter-sealed.error';
import { RecipientUnreachableError } from '../domain/recipient-unreachable.error';

export function toLetterHttpError(error: unknown): unknown {
  if (error instanceof InvalidLetterError) return new BadRequestException(error.message);
  if (error instanceof LetterLimitReachedError) return new ConflictException(error.message);
  if (error instanceof LetterLockedError) return new ConflictException(error.message);
  if (error instanceof RecipientUnreachableError) return new UnprocessableEntityException(error.message);
  if (error instanceof LetterNotFoundError) return new NotFoundException(error.message);
  if (error instanceof LetterSealedError) {
    return new ForbiddenException({
      statusCode: HttpStatus.FORBIDDEN,
      error: 'Forbidden',
      message: 'This letter is still sealed',
      deliverAt: error.deliverAt.toISOString(),
    });
  }
  return error;
}

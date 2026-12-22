import { FutureLetterEntity } from './future-letter.repository';

export type LetterStatus = 'sealed' | 'ready' | 'opened';

export function letterStatus(letter: Pick<FutureLetterEntity, 'deliverAt' | 'openedAt'>, now: Date): LetterStatus {
  if (letter.openedAt) return 'opened';
  return letter.deliverAt.getTime() <= now.getTime() ? 'ready' : 'sealed';
}

export type SentLetterStatus = 'sealed' | 'delivered' | 'opened';

/** How a letter sent to someone else looks from the sender's side. */
export function sentLetterStatus(letter: Pick<FutureLetterEntity, 'deliverAt' | 'openedAt'>, now: Date): SentLetterStatus {
  if (letter.openedAt) return 'opened';
  return letter.deliverAt.getTime() <= now.getTime() ? 'delivered' : 'sealed';
}

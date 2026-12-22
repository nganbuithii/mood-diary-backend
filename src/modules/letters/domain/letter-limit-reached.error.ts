export class LetterLimitReachedError extends Error {
  constructor(limit: number, message = `You already have ${limit} sealed letters waiting`) {
    super(message);
    this.name = 'LetterLimitReachedError';
  }
}

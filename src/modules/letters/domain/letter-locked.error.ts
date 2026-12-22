export class LetterLockedError extends Error {
  constructor(hours: number) {
    super(`A letter can't be cancelled in the last ${hours} hours before it arrives`);
    this.name = 'LetterLockedError';
  }
}

export class InvalidPageReturnError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidPageReturnError';
  }
}

export class RecipientUnreachableError extends Error {
  constructor(message = "We can't deliver letters to this address") {
    super(message);
    this.name = 'RecipientUnreachableError';
  }
}

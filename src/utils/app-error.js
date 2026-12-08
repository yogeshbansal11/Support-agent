/** An error we expect (bad input, not found...). Anything else is a bug and becomes a 500. */
export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code; // a fixed word that code (and later the AI) can check, e.g. 'order_not_found'
  }
}

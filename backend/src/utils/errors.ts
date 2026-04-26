/**
 * Typed error classes for structured error handling.
 *
 * AppError is the base class; subclasses carry semantic meaning
 * and appropriate HTTP status codes. The global error handler
 * checks instanceof to determine the response shape.
 */

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly fields?: Record<string, string>;

  constructor(message: string, statusCode: number, fields?: Record<string, string>) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.fields = fields;

    // Maintain proper prototype chain for instanceof checks
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(fields: Record<string, string>) {
    super('Validation failed', 400, fields);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409);
  }
}

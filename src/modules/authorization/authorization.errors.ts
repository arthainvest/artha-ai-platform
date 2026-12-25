import { NextResponse } from "next/server";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = "Authentication required") {
    super("UNAUTHENTICATED", message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super("FORBIDDEN", message, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super("NOT_FOUND", message, 404);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid request data") {
    super("VALIDATION_ERROR", message, 400);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict") {
    super("CONFLICT", message, 409);
  }
}

export class UnprocessableEntityError extends AppError {
  constructor(message = "Operation is not valid for the current resource state") {
    super("UNPROCESSABLE_ENTITY", message, 422);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = "Request body exceeds maximum allowed size") {
    super("PAYLOAD_TOO_LARGE", message, 413);
  }
}

export class RateLimitError extends AppError {
  public readonly retryAfterSeconds: number;

  constructor(
    retryAfterSeconds = 60,
    message = "Too many requests. Please try again later."
  ) {
    super("RATE_LIMIT_EXCEEDED", message, 429);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

/**
 * Converts any thrown error into a safe JSON NextResponse without leaking
 * internal stack traces, SQL errors, or secrets.
 */
export function toErrorResponse(error: unknown): NextResponse<ApiErrorBody> {
  if (error instanceof RateLimitError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(error.retryAfterSeconds),
        },
      }
    );
  }

  if (error instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.statusCode }
    );
  }

  console.error(
    "Unhandled API error:",
    error instanceof Error ? error.message : "Unknown error"
  );

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred",
      },
    },
    { status: 500 }
  );
}


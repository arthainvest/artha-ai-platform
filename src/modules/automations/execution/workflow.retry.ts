import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";

export type FailureKind = "permanent" | "authorization" | "transient";

export function classifyWorkflowError(error: unknown): {
  kind: FailureKind;
  code: string;
} {
  if (
    error instanceof ForbiddenError ||
    error instanceof UnauthenticatedError
  ) {
    return { kind: "authorization", code: error.code };
  }

  if (
    error instanceof ValidationError ||
    error instanceof UnprocessableEntityError ||
    error instanceof NotFoundError
  ) {
    return { kind: "permanent", code: error.code };
  }

  return { kind: "transient", code: "TRANSIENT_EXECUTION_ERROR" };
}

/**
 * Computes exponential backoff with bounded jitter (<= maxMs).
 */
export function computeRetryDelayMs(
  attemptCount: number,
  baseMs: number,
  maxMs: number,
  randomFn: () => number = Math.random
): number {
  const exponent = Math.max(0, attemptCount - 1);
  const rawDelay = Math.min(maxMs, baseMs * Math.pow(2, exponent));
  const jitter = Math.floor(rawDelay * 0.2 * Math.max(0, Math.min(1, randomFn())));
  return Math.min(maxMs, rawDelay + jitter);
}


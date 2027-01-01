/**
 * Frontend API error normalization aligned with backend AppError & toErrorResponse.
 * Preserves machine-readable backend error codes and strips raw stack traces.
 */

export type NormalizedErrorKind =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "stale_revision"
  | "payload_too_large"
  | "rate_limited"
  | "feature_disabled"
  | "provider_unavailable"
  | "unprocessable"
  | "server_error"
  | "network_error"
  | "aborted";

export interface BackendErrorEnvelope {
  error?: {
    code?: unknown;
    message?: unknown;
  };
}

export interface ApiClientErrorOptions {
  kind: NormalizedErrorKind;
  code: string;
  message: string;
  statusCode: number;
  retryAfterSeconds?: number;
}

export class ApiClientError extends Error {
  public readonly kind: NormalizedErrorKind;
  public readonly code: string;
  public readonly statusCode: number;
  public readonly retryAfterSeconds?: number;

  constructor(options: ApiClientErrorOptions) {
    super(options.message);
    this.name = "ApiClientError";
    this.kind = options.kind;
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  public get isRetryable(): boolean {
    return (
      this.kind === "network_error" ||
      this.kind === "provider_unavailable" ||
      this.kind === "server_error"
    );
  }
}

const DEFAULT_MESSAGES: Record<NormalizedErrorKind, string> = {
  validation: "Please check the submitted fields and try again.",
  unauthenticated: "Please sign in to continue.",
  forbidden: "You do not have permission to perform this action.",
  not_found: "The requested resource could not be found.",
  conflict: "This action conflicts with the current state of the resource.",
  stale_revision:
    "This record was updated elsewhere. Refresh to load the latest revision.",
  payload_too_large: "The submitted payload exceeds the allowed size limit.",
  rate_limited: "Too many requests. Please wait a moment and try again.",
  feature_disabled: "This feature is not enabled for your organization.",
  provider_unavailable:
    "An external service is currently unavailable. Please try again shortly.",
  unprocessable: "This operation cannot be completed in the current state.",
  server_error: "An unexpected server error occurred. Please try again.",
  network_error: "Network connection failed. Check your connection and retry.",
  aborted: "The request was cancelled.",
};

function inferKindFromStatusAndCode(
  status: number,
  code: string,
  message: string
): NormalizedErrorKind {
  const lowerMsg = message.toLowerCase();
  const upperCode = code.toUpperCase();

  if (status === 400 || upperCode === "VALIDATION_ERROR") {
    return "validation";
  }
  if (status === 401 || upperCode === "UNAUTHENTICATED") {
    return "unauthenticated";
  }
  if (status === 403 || upperCode === "FORBIDDEN") {
    if (lowerMsg.includes("entitle") || lowerMsg.includes("feature")) {
      return "feature_disabled";
    }
    return "forbidden";
  }
  if (status === 404 || upperCode === "NOT_FOUND") {
    return "not_found";
  }
  if (status === 409 || upperCode === "CONFLICT") {
    if (lowerMsg.includes("revision") || lowerMsg.includes("stale")) {
      return "stale_revision";
    }
    return "conflict";
  }
  if (status === 413 || upperCode === "PAYLOAD_TOO_LARGE") {
    return "payload_too_large";
  }
  if (status === 422 || upperCode === "UNPROCESSABLE_ENTITY") {
    if (lowerMsg.includes("disabled")) {
      return "feature_disabled";
    }
    if (lowerMsg.includes("unavailable") || lowerMsg.includes("provider")) {
      return "provider_unavailable";
    }
    return "unprocessable";
  }
  if (status === 429 || upperCode === "RATE_LIMIT_EXCEEDED") {
    return "rate_limited";
  }
  if (status === 502 || status === 503 || status === 504) {
    return "provider_unavailable";
  }
  return "server_error";
}

export function normalizeHttpError(
  status: number,
  body: unknown,
  retryAfterHeader?: string | null
): ApiClientError {
  const envelope = (
    body && typeof body === "object" ? body : {}
  ) as BackendErrorEnvelope;

  const rawCode =
    typeof envelope.error?.code === "string" && envelope.error.code.length > 0
      ? envelope.error.code
      : `HTTP_${status}`;

  const rawMessage =
    typeof envelope.error?.message === "string" &&
    envelope.error.message.length > 0
      ? envelope.error.message
      : "";

  const kind = inferKindFromStatusAndCode(status, rawCode, rawMessage);
  const message = rawMessage || DEFAULT_MESSAGES[kind];

  const parsedRetryAfter = retryAfterHeader
    ? Number.parseInt(retryAfterHeader, 10)
    : undefined;
  const retryAfterSeconds =
    typeof parsedRetryAfter === "number" && Number.isFinite(parsedRetryAfter)
      ? parsedRetryAfter
      : undefined;

  return new ApiClientError({
    kind,
    code: rawCode,
    message,
    statusCode: status,
    retryAfterSeconds,
  });
}

export function normalizeThrownError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error;
  }

  if (
    error instanceof DOMException &&
    error.name === "AbortError"
  ) {
    return new ApiClientError({
      kind: "aborted",
      code: "REQUEST_ABORTED",
      message: DEFAULT_MESSAGES.aborted,
      statusCode: 0,
    });
  }

  if (error instanceof Error && error.name === "AbortError") {
    return new ApiClientError({
      kind: "aborted",
      code: "REQUEST_ABORTED",
      message: DEFAULT_MESSAGES.aborted,
      statusCode: 0,
    });
  }

  return new ApiClientError({
    kind: "network_error",
    code: "NETWORK_ERROR",
    message: DEFAULT_MESSAGES.network_error,
    statusCode: 0,
  });
}


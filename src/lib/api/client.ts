import { normalizeHttpError, normalizeThrownError } from "./errors";

export interface ApiRequestOptions<TBody = unknown> {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: TBody;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  idempotencyKey?: string;
}

function buildHeaders(options: ApiRequestOptions): Headers {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");

  if (options.idempotencyKey) {
    headers.set("Idempotency-Key", options.idempotencyKey);
  }

  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body !== undefined && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return headers;
}

function serializeBody(body: unknown): BodyInit | undefined {
  if (body === undefined) {
    return undefined;
  }
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    return body;
  }
  return JSON.stringify(body);
}

async function parseJsonSafely(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    const text = await response.text();
    if (!text) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/**
 * Typed same-origin API request client aligned with backend REST conventions.
 * Never retries unsafe mutations automatically and normalizes all errors.
 */
export async function apiRequest<TResponse, TBody = unknown>(
  path: string,
  options: ApiRequestOptions<TBody> = {}
): Promise<TResponse> {
  const method = options.method ?? "GET";
  const headers = buildHeaders(options);

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: serializeBody(options.body),
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (error) {
    throw normalizeThrownError(error);
  }

  const parsed = await parseJsonSafely(response);

  if (!response.ok) {
    throw normalizeHttpError(
      response.status,
      parsed,
      response.headers.get("retry-after")
    );
  }

  return parsed as TResponse;
}

export const apiClient = {
  get: <TResponse>(
    path: string,
    options?: Omit<ApiRequestOptions<never>, "method" | "body">
  ) => apiRequest<TResponse>(path, { ...options, method: "GET" }),

  post: <TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: Omit<ApiRequestOptions<TBody>, "method" | "body">
  ) => apiRequest<TResponse, TBody>(path, { ...options, method: "POST", body }),

  patch: <TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: Omit<ApiRequestOptions<TBody>, "method" | "body">
  ) => apiRequest<TResponse, TBody>(path, { ...options, method: "PATCH", body }),

  put: <TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: Omit<ApiRequestOptions<TBody>, "method" | "body">
  ) => apiRequest<TResponse, TBody>(path, { ...options, method: "PUT", body }),

  delete: <TResponse>(
    path: string,
    options?: Omit<ApiRequestOptions<never>, "method" | "body">
  ) => apiRequest<TResponse>(path, { ...options, method: "DELETE" }),
};


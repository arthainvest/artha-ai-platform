import { z } from "zod";
import {
  PayloadTooLargeError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const paginationQuerySchema = z.object({
  page: z.coerce
    .number()
    .int("page must be an integer")
    .min(1, "page must be at least 1")
    .default(1),
  limit: z.coerce
    .number()
    .int("limit must be an integer")
    .min(1, "limit must be at least 1")
    .max(MAX_PAGE_SIZE, `limit must be at most ${MAX_PAGE_SIZE}`)
    .default(DEFAULT_PAGE_SIZE),
});

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: PaginationMeta;
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number
): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

export const DEFAULT_MAX_JSON_BODY_BYTES = 1048576;

export async function parseJsonBody(
  request: Request,
  maxBytes: number = DEFAULT_MAX_JSON_BODY_BYTES
): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw new ValidationError("Request body could not be read");
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new PayloadTooLargeError();
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new ValidationError("Request body must be valid JSON");
  }
}

export function searchParamsToObject(
  searchParams: URLSearchParams
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (value !== "") {
      result[key] = value;
    }
  }
  return result;
}


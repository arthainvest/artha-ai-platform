import { QueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api/errors";

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) {
    return false;
  }
  if (error instanceof ApiClientError) {
    return error.isRetryable;
  }
  return false;
}

/**
 * Creates a configured TanStack QueryClient with conservative defaults:
 * - Short staleTime (30s) so sensitive financial/compliance state stays fresh
 * - No automatic retries on 4xx or unsafe mutations
 * - No refetch-on-window-focus noise in professional workflows
 */
export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30 * 1000,
        gcTime: 5 * 60 * 1000,
        retry: shouldRetryQuery,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}


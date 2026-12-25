import type { ProviderErrorCategory } from "../providers/notification-provider.interface";

export function computeDeliveryRetryDelayMs(
  attemptCount: number,
  baseMs: number,
  maxMs: number,
  providerRetryAfterMs?: number
): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attemptCount - 1)));
  const jitter = Math.floor(Math.random() * Math.min(1000, exp * 0.2));
  const computed = Math.min(maxMs, exp + jitter);
  if (providerRetryAfterMs && providerRetryAfterMs > 0) {
    return Math.min(maxMs, Math.max(computed, providerRetryAfterMs));
  }
  return computed;
}

export function isRetryableDeliveryCategory(
  category: ProviderErrorCategory
): boolean {
  return category === "transient" || category === "rate_limit";
}


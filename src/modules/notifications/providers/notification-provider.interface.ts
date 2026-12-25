export type ProviderErrorCategory =
  | "transient"
  | "rate_limit"
  | "permanent_validation"
  | "auth_config"
  | "ambiguous_outcome"
  | "unknown";

export interface ProviderSendRequest {
  to: string;
  subject: string;
  text: string;
  html?: string;
  idempotencyKey: string;
  replyTo?: string;
}

export interface ProviderSendResponse {
  accepted: boolean;
  providerName: string;
  providerMessageId: string | null;
}

export interface NotificationEmailProvider {
  readonly name: string;
  supportsIdempotency(): boolean;
  validateConfiguration(): { valid: boolean; reason?: string };
  send(request: ProviderSendRequest): Promise<ProviderSendResponse>;
  classifyError(error: unknown): {
    category: ProviderErrorCategory;
    safeCode: string;
    retryAfterMs?: number;
  };
}


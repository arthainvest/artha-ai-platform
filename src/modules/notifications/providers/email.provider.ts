import type {
  NotificationEmailProvider,
  ProviderErrorCategory,
  ProviderSendRequest,
  ProviderSendResponse,
} from "./notification-provider.interface";

export class EmailProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailProviderConfigError";
  }
}

export class EmailProviderHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly retryAfterMs?: number,
    message = "Email provider HTTP error"
  ) {
    super(message);
    this.name = "EmailProviderHttpError";
  }
}

export class EmailProviderAmbiguousError extends Error {
  constructor(message = "Ambiguous provider response or timeout") {
    super(message);
    this.name = "EmailProviderAmbiguousError";
  }
}

export interface ResendProviderConfig {
  apiKey?: string;
  fromAddress?: string;
  replyToAddress?: string;
  timeoutMs?: number;
}

/**
 * Resend HTTP API adapter using fetch + AbortSignal.timeout and
 * `Idempotency-Key` header support.
 */
export class ResendEmailProvider implements NotificationEmailProvider {
  public readonly name = "resend";

  constructor(private readonly config: ResendProviderConfig) {}

  public supportsIdempotency(): boolean {
    return true;
  }

  public validateConfiguration(): { valid: boolean; reason?: string } {
    if (!this.config.apiKey) {
      return { valid: false, reason: "missing_resend_api_key" };
    }
    if (!this.config.fromAddress) {
      return { valid: false, reason: "missing_email_from_address" };
    }
    return { valid: true };
  }

  public async send(
    request: ProviderSendRequest
  ): Promise<ProviderSendResponse> {
    const check = this.validateConfiguration();
    if (!check.valid) {
      throw new EmailProviderConfigError(
        `Resend email provider is not configured: ${check.reason}`
      );
    }

    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": request.idempotencyKey,
        },
        body: JSON.stringify({
          from: this.config.fromAddress,
          to: [request.to],
          subject: request.subject,
          text: request.text,
          ...(request.html ? { html: request.html } : {}),
          ...(request.replyTo || this.config.replyToAddress
            ? { reply_to: request.replyTo ?? this.config.replyToAddress }
            : {}),
        }),
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 15000),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError")
      ) {
        throw new EmailProviderAmbiguousError(
          "Resend API request timed out after possible submission"
        );
      }
      throw error;
    }

    if (!response.ok) {
      const retryAfterHeader = response.headers.get("retry-after");
      const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      const retryAfterMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? retryAfterSec * 1000
          : undefined;
      throw new EmailProviderHttpError(
        response.status,
        retryAfterMs,
        `Resend API returned HTTP ${response.status}`
      );
    }

    let data: { id?: unknown };
    try {
      data = (await response.json()) as { id?: unknown };
    } catch {
      throw new EmailProviderAmbiguousError(
        "Resend API returned 2xx with unreadable JSON body"
      );
    }

    if (typeof data.id !== "string" || data.id.length === 0) {
      throw new EmailProviderAmbiguousError(
        "Resend API returned 2xx without a provider message ID"
      );
    }

    return {
      accepted: true,
      providerName: this.name,
      providerMessageId: data.id,
    };
  }

  public classifyError(error: unknown): {
    category: ProviderErrorCategory;
    safeCode: string;
    retryAfterMs?: number;
  } {
    if (error instanceof EmailProviderConfigError) {
      return { category: "auth_config", safeCode: "PROVIDER_NOT_CONFIGURED" };
    }
    if (error instanceof EmailProviderAmbiguousError) {
      return {
        category: "ambiguous_outcome",
        safeCode: "AMBIGUOUS_PROVIDER_OUTCOME",
      };
    }
    if (error instanceof EmailProviderHttpError) {
      if (error.statusCode === 401 || error.statusCode === 403) {
        return { category: "auth_config", safeCode: "PROVIDER_AUTH_ERROR" };
      }
      if (error.statusCode === 429) {
        return {
          category: "rate_limit",
          safeCode: "PROVIDER_RATE_LIMITED",
          retryAfterMs: error.retryAfterMs,
        };
      }
      if (error.statusCode >= 400 && error.statusCode < 500) {
        return {
          category: "permanent_validation",
          safeCode: "PROVIDER_VALIDATION_ERROR",
        };
      }
      if (error.statusCode >= 500) {
        return { category: "transient", safeCode: "PROVIDER_SERVER_ERROR" };
      }
    }
    return { category: "transient", safeCode: "PROVIDER_NETWORK_ERROR" };
  }
}

/**
 * Deterministic in-memory test double. Never performs network calls.
 */
export class MockEmailProvider implements NotificationEmailProvider {
  public readonly name = "mock";
  public readonly sentRequests: ProviderSendRequest[] = [];
  private nextHandler: ((req: ProviderSendRequest) => Promise<ProviderSendResponse>) | null =
    null;

  public setNextHandler(
    handler: ((req: ProviderSendRequest) => Promise<ProviderSendResponse>) | null
  ): void {
    this.nextHandler = handler;
  }

  public supportsIdempotency(): boolean {
    return true;
  }

  public validateConfiguration(): { valid: boolean; reason?: string } {
    return { valid: true };
  }

  public async send(
    request: ProviderSendRequest
  ): Promise<ProviderSendResponse> {
    if (this.nextHandler) {
      return this.nextHandler(request);
    }
    this.sentRequests.push(request);
    return {
      accepted: true,
      providerName: this.name,
      providerMessageId: `mock-msg-${this.sentRequests.length}`,
    };
  }

  public classifyError(error: unknown): {
    category: ProviderErrorCategory;
    safeCode: string;
    retryAfterMs?: number;
  } {
    return new ResendEmailProvider({}).classifyError(error);
  }
}


import type {
  NotificationEmailProvider,
  ProviderErrorCategory,
  ProviderSendResponse,
} from "./notification-provider.interface";

export class ProviderDisabledError extends Error {
  public readonly safeCode = "PROVIDER_DISABLED";

  constructor(message = "External email delivery provider is disabled") {
    super(message);
    this.name = "ProviderDisabledError";
  }
}

export class DisabledEmailProvider implements NotificationEmailProvider {
  public readonly name = "disabled";

  public supportsIdempotency(): boolean {
    return false;
  }

  public validateConfiguration(): { valid: boolean; reason?: string } {
    return { valid: false, reason: "provider_disabled" };
  }

  public async send(): Promise<ProviderSendResponse> {
    throw new ProviderDisabledError();
  }

  public classifyError(): {
    category: ProviderErrorCategory;
    safeCode: string;
  } {
    return {
      category: "auth_config",
      safeCode: "PROVIDER_DISABLED",
    };
  }
}


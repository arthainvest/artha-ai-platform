import { getEnv } from "@/config/env";
import { DisabledEmailProvider } from "./disabled.provider";
import { MockEmailProvider, ResendEmailProvider } from "./email.provider";
import type { NotificationEmailProvider } from "./notification-provider.interface";

let testOverrideProvider: NotificationEmailProvider | null = null;

export function setTestEmailProvider(
  provider: NotificationEmailProvider | null
): void {
  testOverrideProvider = provider;
}

export function getEmailProvider(): NotificationEmailProvider {
  if (testOverrideProvider) {
    return testOverrideProvider;
  }

  const env = getEnv();
  if (!env.EMAIL_DELIVERY_ENABLED || env.EMAIL_PROVIDER === "disabled") {
    return new DisabledEmailProvider();
  }

  if (env.EMAIL_PROVIDER === "mock") {
    return new MockEmailProvider();
  }

  return new ResendEmailProvider({
    apiKey: env.RESEND_API_KEY,
    fromAddress: env.EMAIL_FROM_ADDRESS,
    replyToAddress: env.EMAIL_REPLY_TO_ADDRESS,
  });
}


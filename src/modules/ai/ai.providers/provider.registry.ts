import { AiConfigurationError } from "../ai.errors";
import type { AiProvider } from "./ai-provider.interface";
import { anthropicProvider } from "./anthropic.provider";

const PROVIDERS: Readonly<Record<string, AiProvider>> = {
  anthropic: anthropicProvider,
};

export function getAiProvider(providerName: string): AiProvider {
  const normalized = providerName.trim().toLowerCase();
  const provider = PROVIDERS[normalized];
  if (!provider) {
    throw new AiConfigurationError(
      `Unsupported AI model provider "${providerName}"`
    );
  }
  return provider;
}


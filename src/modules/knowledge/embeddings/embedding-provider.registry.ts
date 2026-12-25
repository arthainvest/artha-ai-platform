import { getEnv } from "@/config/env";
import { EmbeddingProviderError } from "../knowledge.errors";
import type { EmbeddingProvider } from "./embedding-provider.interface";
import { openAiEmbeddingProvider } from "./openai-embedding.provider";

const PROVIDERS: Readonly<Record<string, EmbeddingProvider>> = {
  openai: openAiEmbeddingProvider,
};

export function getEmbeddingProvider(providerName?: string): EmbeddingProvider {
  const selected = (providerName ?? getEnv().EMBEDDING_PROVIDER)
    .trim()
    .toLowerCase();
  const provider = PROVIDERS[selected];
  if (!provider) {
    throw new EmbeddingProviderError(
      `Unsupported embedding provider "${selected}"`,
      500
    );
  }
  return provider;
}


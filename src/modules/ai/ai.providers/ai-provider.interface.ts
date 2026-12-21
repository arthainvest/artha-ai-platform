import type { AiProviderRequest, AiProviderResponse } from "../ai.types";

export interface AiProvider {
  readonly providerName: string;
  generateResponse(request: AiProviderRequest): Promise<AiProviderResponse>;
}


import Anthropic from "@anthropic-ai/sdk";
import { getAnthropicApiKey } from "@/config/env";
import { AiConfigurationError, AiProviderError } from "../ai.errors";
import type { AiProviderRequest, AiProviderResponse } from "../ai.types";
import type { AiProvider } from "./ai-provider.interface";

const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504, 529]);

export interface AnthropicProviderOptions {
  apiKeyProvider?: () => string;
  clientFactory?: (apiKey: string, timeoutMs: number) => Anthropic;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(error: unknown): {
  retryable: boolean;
  statusCode: number;
  message: string;
} {
  if (error instanceof Anthropic.APIError) {
    const status = error.status ?? 502;
    return {
      retryable: RETRYABLE_STATUS_CODES.has(status),
      statusCode: status === 429 ? 429 : 502,
      message:
        status === 401 || status === 403
          ? "AI provider authentication failed"
          : `AI provider returned status ${status}`,
    };
  }

  if (error instanceof Error && /timeout|timed out|abort/i.test(error.message)) {
    return {
      retryable: true,
      statusCode: 504,
      message: "AI provider request timed out",
    };
  }

  return {
    retryable: false,
    statusCode: 502,
    message: "AI provider request failed",
  };
}

export class AnthropicProvider implements AiProvider {
  public readonly providerName = "anthropic" as const;
  private readonly apiKeyProvider: () => string;
  private readonly clientFactory: (
    apiKey: string,
    timeoutMs: number
  ) => Anthropic;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: AnthropicProviderOptions = {}) {
    this.apiKeyProvider = options.apiKeyProvider ?? getAnthropicApiKey;
    this.clientFactory =
      options.clientFactory ??
      ((apiKey, timeoutMs) =>
        new Anthropic({
          apiKey,
          timeout: timeoutMs,
          // Retries are explicitly managed by our controlled retry loop
          maxRetries: 0,
        }));
    this.maxRetries = options.maxRetries ?? 2;
    this.sleep = options.sleep ?? defaultSleep;
  }

  public async generateResponse(
    request: AiProviderRequest
  ): Promise<AiProviderResponse> {
    if (!request.model.trim()) {
      throw new AiConfigurationError("Anthropic model name is required");
    }
    if (request.messages.length === 0) {
      throw new AiConfigurationError(
        "At least one conversation message is required"
      );
    }

    let apiKey: string;
    try {
      apiKey = this.apiKeyProvider();
    } catch {
      throw new AiConfigurationError(
        "ANTHROPIC_API_KEY is not configured on the server"
      );
    }

    const client = this.clientFactory(apiKey, request.timeoutMs);

    let lastFailure: { statusCode: number; message: string } | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await client.messages.create({
          model: request.model,
          max_tokens: request.maxTokens,
          system: request.systemPrompt,
          messages: request.messages,
        });

        const textBlocks = response.content
          .filter(
            (block): block is Anthropic.TextBlock => block.type === "text"
          )
          .map((block) => block.text);

        const rawText = textBlocks.join("\n").trim();
        if (!rawText) {
          throw new AiProviderError(
            "AI provider returned an empty text response",
            502,
            false
          );
        }

        return {
          rawText,
          model: response.model,
          stopReason: response.stop_reason ?? null,
          usage: {
            inputTokens: response.usage?.input_tokens ?? 0,
            outputTokens: response.usage?.output_tokens ?? 0,
          },
        };
      } catch (error) {
        if (error instanceof AiProviderError && !error.retryable) {
          throw error;
        }

        const classified = isRetryableError(error);
        lastFailure = {
          statusCode: classified.statusCode,
          message: classified.message,
        };

        if (!classified.retryable || attempt >= this.maxRetries) {
          throw new AiProviderError(
            classified.message,
            classified.statusCode,
            false
          );
        }

        const backoffMs = 250 * Math.pow(2, attempt);
        await this.sleep(backoffMs);
      }
    }

    throw new AiProviderError(
      lastFailure?.message ?? "AI provider request failed",
      lastFailure?.statusCode ?? 502,
      false
    );
  }
}

export const anthropicProvider = new AnthropicProvider();

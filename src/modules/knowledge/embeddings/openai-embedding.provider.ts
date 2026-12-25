import { getEnv, getOpenAiApiKey } from "@/config/env";
import { EmbeddingProviderError } from "../knowledge.errors";
import type {
  EmbeddingBatchResult,
  EmbeddingProvider,
} from "./embedding-provider.interface";

const RETRYABLE_HTTP_STATUS = new Set([408, 429, 500, 502, 503, 504]);

export interface OpenAiEmbeddingOptions {
  apiKeyProvider?: () => string;
  modelProvider?: () => string;
  dimensionsProvider?: () => number;
  timeoutMsProvider?: () => number;
  batchSizeProvider?: () => number;
  fetchFn?: typeof fetch;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

interface OpenAiEmbeddingsApiResponse {
  data?: Array<{
    index?: number;
    embedding?: unknown;
  }>;
  error?: {
    message?: string;
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class OpenAiEmbeddingProvider implements EmbeddingProvider {
  public readonly providerName = "openai" as const;
  private readonly apiKeyProvider: () => string;
  private readonly modelProvider: () => string;
  private readonly dimensionsProvider: () => number;
  private readonly timeoutMsProvider: () => number;
  private readonly batchSizeProvider: () => number;
  private readonly fetchFn: typeof fetch;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: OpenAiEmbeddingOptions = {}) {
    this.apiKeyProvider = options.apiKeyProvider ?? getOpenAiApiKey;
    this.modelProvider =
      options.modelProvider ?? (() => getEnv().EMBEDDING_MODEL);
    this.dimensionsProvider =
      options.dimensionsProvider ?? (() => getEnv().EMBEDDING_DIMENSIONS);
    this.timeoutMsProvider =
      options.timeoutMsProvider ?? (() => getEnv().EMBEDDING_TIMEOUT_MS);
    this.batchSizeProvider =
      options.batchSizeProvider ?? (() => getEnv().EMBEDDING_BATCH_SIZE);
    this.fetchFn = options.fetchFn ?? fetch;
    this.maxRetries = options.maxRetries ?? 2;
    this.sleep = options.sleep ?? defaultSleep;
  }

  public get modelName(): string {
    return this.modelProvider();
  }

  public get dimensions(): number {
    return this.dimensionsProvider();
  }

  private validateVector(
    raw: unknown,
    expectedDimensions: number
  ): number[] {
    if (!Array.isArray(raw) || raw.length !== expectedDimensions) {
      throw new EmbeddingProviderError(
        `Embedding dimension mismatch: expected ${expectedDimensions}, received ${Array.isArray(raw) ? raw.length : "non-array"}`
      );
    }

    for (let i = 0; i < raw.length; i++) {
      if (typeof raw[i] !== "number" || !Number.isFinite(raw[i])) {
        throw new EmbeddingProviderError(
          "Embedding vector contains non-finite numeric values"
        );
      }
    }

    return raw as number[];
  }

  private async embedSingleBatch(
    batch: readonly string[],
    apiKey: string,
    model: string,
    expectedDimensions: number,
    timeoutMs: number
  ): Promise<number[][]> {
    let lastError: EmbeddingProviderError | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await this.fetchFn(
          "https://api.openai.com/v1/embeddings",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              input: batch,
              dimensions: expectedDimensions,
            }),
            signal: AbortSignal.timeout(timeoutMs),
          }
        );

        if (!response.ok) {
          const status = response.status;
          const retryable = RETRYABLE_HTTP_STATUS.has(status);
          const safeMessage =
            status === 401 || status === 403
              ? "Embedding provider authentication failed"
              : `Embedding provider returned status ${status}`;
          const err = new EmbeddingProviderError(
            safeMessage,
            status === 429 ? 429 : 502
          );
          if (!retryable || attempt >= this.maxRetries) {
            throw err;
          }
          lastError = err;
          await this.sleep(250 * Math.pow(2, attempt));
          continue;
        }

        const payload = (await response.json()) as OpenAiEmbeddingsApiResponse;
        const items = payload.data;
        if (!Array.isArray(items) || items.length !== batch.length) {
          throw new EmbeddingProviderError(
            "Embedding provider returned an unexpected number of vectors"
          );
        }

        const sorted = [...items].sort(
          (a, b) => (a.index ?? 0) - (b.index ?? 0)
        );
        return sorted.map((item) =>
          this.validateVector(item.embedding, expectedDimensions)
        );
      } catch (error) {
        if (error instanceof EmbeddingProviderError) {
          throw error;
        }

        const isTimeout =
          error instanceof Error &&
          /timeout|timed out|abort/i.test(error.message);
        const err = new EmbeddingProviderError(
          isTimeout
            ? "Embedding provider request timed out"
            : "Embedding provider network request failed",
          isTimeout ? 504 : 502
        );
        if (attempt >= this.maxRetries) {
          throw err;
        }
        lastError = err;
        await this.sleep(250 * Math.pow(2, attempt));
      }
    }

    throw lastError ?? new EmbeddingProviderError("Embedding request failed");
  }

  public async embedTexts(
    texts: readonly string[]
  ): Promise<EmbeddingBatchResult> {
    if (texts.length === 0) {
      return {
        embeddings: [],
        provider: this.providerName,
        model: this.modelName,
        dimensions: this.dimensions,
        requestCount: 0,
      };
    }

    let apiKey: string;
    try {
      apiKey = this.apiKeyProvider();
    } catch {
      throw new EmbeddingProviderError(
        "OPENAI_API_KEY is not configured on the server",
        500
      );
    }

    const model = this.modelName;
    const expectedDimensions = this.dimensions;
    const timeoutMs = this.timeoutMsProvider();
    const batchSize = Math.max(1, this.batchSizeProvider());

    const allEmbeddings: number[][] = [];
    let requestCount = 0;

    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const vectors = await this.embedSingleBatch(
        batch,
        apiKey,
        model,
        expectedDimensions,
        timeoutMs
      );
      allEmbeddings.push(...vectors);
      requestCount++;
    }

    return {
      embeddings: allEmbeddings,
      provider: this.providerName,
      model,
      dimensions: expectedDimensions,
      requestCount,
    };
  }
}

export const openAiEmbeddingProvider = new OpenAiEmbeddingProvider();


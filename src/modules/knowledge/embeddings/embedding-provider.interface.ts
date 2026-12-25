export interface EmbeddingBatchResult {
  embeddings: number[][];
  provider: string;
  model: string;
  dimensions: number;
  requestCount: number;
}

export interface EmbeddingProvider {
  readonly providerName: string;
  readonly modelName: string;
  readonly dimensions: number;
  embedTexts(texts: readonly string[]): Promise<EmbeddingBatchResult>;
}


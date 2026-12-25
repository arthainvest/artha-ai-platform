import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import { OpenAiEmbeddingProvider } from "@/modules/knowledge/embeddings/openai-embedding.provider";
import { EmbeddingProviderError } from "@/modules/knowledge/knowledge.errors";
import { fuseHybridResults } from "@/modules/knowledge/retrieval/hybrid-search";
import { retrieveApprovedKnowledge } from "@/modules/knowledge/retrieval/retrieval.service";

describe("OpenAiEmbeddingProvider", () => {
  it("fails cleanly when OPENAI_API_KEY is missing", async () => {
    const provider = new OpenAiEmbeddingProvider({
      apiKeyProvider: () => {
        throw new Error("missing");
      },
    });
    await expect(provider.embedTexts(["test"])).rejects.toThrow(
      EmbeddingProviderError
    );
  });

  it("batches requests, retries 429, and validates dimensions and finite numbers", async () => {
    const vec = Array.from({ length: 1536 }, (_, i) => i * 0.0001);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limit", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ index: 0, embedding: vec }],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ index: 0, embedding: vec }],
          }),
          { status: 200 }
        )
      );

    const provider = new OpenAiEmbeddingProvider({
      apiKeyProvider: () => "sk-test-placeholder",
      modelProvider: () => "text-embedding-3-small",
      dimensionsProvider: () => 1536,
      batchSizeProvider: () => 1,
      timeoutMsProvider: () => 5000,
      fetchFn: fetchMock as unknown as typeof fetch,
      sleep: async () => undefined,
    });

    const result = await provider.embedTexts(["chunk 1", "chunk 2"]);
    expect(result.embeddings).toHaveLength(2);
    expect(result.requestCount).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rejects mismatched dimensions and non-finite vectors", async () => {
    const badDimFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ data: [{ index: 0, embedding: [0.1, 0.2] }] }),
        { status: 200 }
      )
    );
    const p1 = new OpenAiEmbeddingProvider({
      apiKeyProvider: () => "sk-test",
      dimensionsProvider: () => 1536,
      fetchFn: badDimFetch as unknown as typeof fetch,
    });
    await expect(p1.embedTexts(["x"])).rejects.toThrow(/dimension mismatch/i);

    const nanVec = Array.from({ length: 1536 }, () => null);
    const badValFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ data: [{ index: 0, embedding: nanVec }] }),
        { status: 200 }
      )
    );
    const p2 = new OpenAiEmbeddingProvider({
      apiKeyProvider: () => "sk-test",
      dimensionsProvider: () => 1536,
      fetchFn: badValFetch as unknown as typeof fetch,
    });
    await expect(p2.embedTexts(["x"])).rejects.toThrow(/non-finite/i);
  });
});

describe("Hybrid RRF retrieval & lexical fallback", () => {
  it("fuses vector and lexical candidates via RRF and deduplicates chunks", () => {
    const c1 = {
      chunkId: "c1",
      documentId: "d1",
      documentTitle: "Doc 1",
      documentVersion: 1,
      chunkIndex: 0,
      content: "Fund A details",
      pageNumber: 1,
      sectionHeading: null,
      sourceReference: null,
      score: 0.9,
    };
    const c2 = { ...c1, chunkId: "c2", chunkIndex: 1, score: 0.8 };
    const c3 = { ...c1, chunkId: "c3", chunkIndex: 2, score: 0.7 };

    const fused = fuseHybridResults([c1, c2], [c2, c3], 5);
    expect(fused.map((r) => r.chunkId)).toEqual(["c2", "c1", "c3"]);
    expect(fused[0]?.matchSource).toBe("hybrid");
  });

  it("redacts sensitive query text and falls back to lexical_only when embeddings fail", async () => {
    const lexicalSpy = vi.fn().mockResolvedValueOnce([
      {
        chunkId: "c1",
        documentId: "d1",
        documentTitle: "Policy",
        documentVersion: 1,
        chunkIndex: 0,
        content: "Approved policy excerpt.",
        pageNumber: 1,
        sectionHeading: "Overview",
        sourceReference: null,
        score: 0.5,
      },
    ]);

    const res = await retrieveApprovedKnowledge(
      "00000000-0000-4000-8000-000000000010",
      "Check my PAN ABCDE1234F policy",
      { topK: 5 },
      {
        db: {} as Database,
        embeddingProvider: {
          providerName: "openai",
          modelName: "text-embedding-3-small",
          dimensions: 1536,
          embedTexts: async () => {
            throw new EmbeddingProviderError("no key");
          },
        },
        lexicalSearchFn: lexicalSpy,
      }
    );

    expect(res.mode).toBe("lexical_only");
    expect(res.sufficientKnowledge).toBe(true);
    expect(res.citations[0]?.sourceId).toBe("SRC-1");
    expect(lexicalSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        queryText: "Check my PAN [REDACTED_PAN] policy",
      })
    );
  });
});


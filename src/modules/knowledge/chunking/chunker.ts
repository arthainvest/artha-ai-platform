import { createHash } from "node:crypto";
import { UnsupportedDocumentError } from "../knowledge.errors";
import type { ParsedDocument } from "../parsers/parser.interface";
import type { ChunkingOptions, DocumentChunkDraft } from "./chunker.types";

export function sha256Hex(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

/**
 * Conservative token estimate (~4 chars per token). Explicitly an estimate.
 */
export function estimateTokenCount(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function splitLongParagraph(
  paragraph: string,
  maxChars: number,
  overlapChars: number
): string[] {
  const sentences = paragraph
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const units = sentences.length > 1 ? sentences : [paragraph];
  const segments: string[] = [];
  let current = "";

  for (const unit of units) {
    if (unit.length > maxChars) {
      if (current) {
        segments.push(current);
        current = "";
      }
      const step = Math.max(1, maxChars - overlapChars);
      for (let start = 0; start < unit.length; start += step) {
        const slice = unit.slice(start, start + maxChars).trim();
        if (slice) {
          segments.push(slice);
        }
        if (start + maxChars >= unit.length) {
          break;
        }
      }
      continue;
    }

    const candidate = current ? `${current} ${unit}` : unit;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) {
        segments.push(current);
      }
      current = unit;
    }
  }

  if (current) {
    segments.push(current);
  }

  return segments;
}

/**
 * Deterministically chunks a parsed document while preserving page/section
 * provenance, overlap, and maximum chunk bounds.
 */
export function chunkParsedDocument(
  parsed: ParsedDocument,
  options: ChunkingOptions
): DocumentChunkDraft[] {
  const maxChars = Math.max(200, options.maxChunkChars);
  const overlapChars = Math.min(
    Math.max(0, options.overlapChars),
    Math.floor(maxChars / 2)
  );

  const chunks: DocumentChunkDraft[] = [];
  let chunkIndex = 0;

  for (const section of parsed.sections) {
    const paragraphs = section.text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    let buffer = "";

    const pushChunk = (rawText: string) => {
      const content = rawText.trim();
      if (!content) {
        return;
      }
      if (chunks.length >= options.maxChunks) {
        throw new UnsupportedDocumentError(
          `Document chunk count exceeds maximum limit of ${options.maxChunks}`
        );
      }
      chunks.push({
        documentId: options.documentId,
        documentVersion: options.documentVersion,
        chunkIndex: chunkIndex++,
        content,
        contentHash: sha256Hex(content),
        estimatedTokenCount: estimateTokenCount(content),
        pageNumber: section.pageNumber,
        sectionHeading: section.heading,
      });
    };

    for (const paragraph of paragraphs) {
      const parts =
        paragraph.length > maxChars
          ? splitLongParagraph(paragraph, maxChars, overlapChars)
          : [paragraph];

      for (const part of parts) {
        const candidate = buffer ? `${buffer}\n\n${part}` : part;
        if (candidate.length <= maxChars) {
          buffer = candidate;
        } else {
          if (buffer) {
            pushChunk(buffer);
            const overlapTail =
              overlapChars > 0 ? buffer.slice(-overlapChars).trim() : "";
            const withOverlap =
              overlapTail && overlapTail.length + part.length + 2 <= maxChars
                ? `${overlapTail}\n\n${part}`
                : part;
            buffer = withOverlap;
          } else {
            buffer = part;
          }
        }
      }
    }

    if (buffer) {
      pushChunk(buffer);
    }
  }

  return chunks;
}


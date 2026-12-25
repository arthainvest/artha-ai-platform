import {
  DocumentParsingError,
  UnsupportedDocumentError,
} from "../knowledge.errors";
import type {
  DocumentParser,
  ParsedDocument,
  ParsedDocumentSection,
  ParserLimits,
} from "./parser.interface";
import { normalizeExtractedText } from "./text.parser";

const HEADING_REGEX = /^(#{1,6})\s+(.+)$/;

export class MarkdownDocumentParser implements DocumentParser {
  public readonly mimeTypes = ["text/markdown", "text/x-markdown"] as const;

  public async parse(
    content: Buffer,
    limits: ParserLimits
  ): Promise<ParsedDocument> {
    if (content.length === 0) {
      throw new DocumentParsingError("Markdown document is empty");
    }

    const normalized = normalizeExtractedText(content.toString("utf8"));
    if (!normalized) {
      throw new DocumentParsingError(
        "Markdown document contains no extractable text"
      );
    }

    if (normalized.length > limits.maxExtractedChars) {
      throw new UnsupportedDocumentError(
        `Extracted text exceeds limit of ${limits.maxExtractedChars} characters`
      );
    }

    const lines = normalized.split("\n");
    const sections: ParsedDocumentSection[] = [];
    let currentHeading: string | null = null;
    let buffer: string[] = [];

    const flush = () => {
      const sectionText = buffer.join("\n").trim();
      if (sectionText) {
        sections.push({
          pageNumber: null,
          heading: currentHeading,
          text: sectionText,
        });
      }
      buffer = [];
    };

    for (const line of lines) {
      const match = line.match(HEADING_REGEX);
      if (match) {
        flush();
        currentHeading = match[2].trim();
        buffer.push(line);
      } else {
        buffer.push(line);
      }
    }
    flush();

    return {
      text: normalized,
      sections:
        sections.length > 0
          ? sections
          : [{ pageNumber: null, heading: null, text: normalized }],
      pageCount: null,
      warnings: [],
    };
  }
}

export const markdownDocumentParser = new MarkdownDocumentParser();


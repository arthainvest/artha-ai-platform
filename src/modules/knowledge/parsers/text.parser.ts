import {
  DocumentParsingError,
  UnsupportedDocumentError,
} from "../knowledge.errors";
import type {
  DocumentParser,
  ParsedDocument,
  ParserLimits,
} from "./parser.interface";

export function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export class TextDocumentParser implements DocumentParser {
  public readonly mimeTypes = ["text/plain"] as const;

  public async parse(
    content: Buffer,
    limits: ParserLimits
  ): Promise<ParsedDocument> {
    if (content.length === 0) {
      throw new DocumentParsingError("Document is empty");
    }

    const decoded = normalizeExtractedText(content.toString("utf8"));
    if (!decoded) {
      throw new DocumentParsingError("Document contains no extractable text");
    }

    if (decoded.length > limits.maxExtractedChars) {
      throw new UnsupportedDocumentError(
        `Extracted text exceeds limit of ${limits.maxExtractedChars} characters`
      );
    }

    return {
      text: decoded,
      sections: [{ pageNumber: null, heading: null, text: decoded }],
      pageCount: null,
      warnings: [],
    };
  }
}

export const textDocumentParser = new TextDocumentParser();


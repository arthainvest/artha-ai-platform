import { inflateSync } from "node:zlib";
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

function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === "n") {
        out += "\n";
        i++;
      } else if (next === "r") {
        out += "\r";
        i++;
      } else if (next === "t") {
        out += "\t";
        i++;
      } else if (next === "\\" || next === "(" || next === ")") {
        out += next;
        i++;
      } else if (/[0-7]/.test(next)) {
        const octal = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0];
        if (octal) {
          out += String.fromCharCode(parseInt(octal, 8));
          i += octal.length;
        }
      } else {
        out += next;
        i++;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (clean.length === 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    return "";
  }
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  let out = "";
  for (let i = 0; i < padded.length; i += 2) {
    const code = parseInt(padded.slice(i, i + 2), 16);
    if (code >= 32 || code === 9 || code === 10 || code === 13) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function extractTextOperators(streamContent: string): string {
  const parts: string[] = [];
  const btEtMatches = streamContent.match(/BT[\s\S]*?ET/g) ?? [];

  for (const block of btEtMatches) {
    const tjMatches =
      block.match(/\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")/g) ?? [];
    for (const tj of tjMatches) {
      const inner = tj.match(/^\(([\s\S]*)\)\s*(?:Tj|'|")$/)?.[1];
      if (inner) {
        parts.push(decodePdfLiteralString(inner));
      }
    }

    const hexTjMatches = block.match(/<[0-9a-fA-F\s]+>\s*Tj/g) ?? [];
    for (const hexTj of hexTjMatches) {
      const inner = hexTj.match(/^<([\s\S]*)>\s*Tj$/)?.[1];
      if (inner) {
        parts.push(decodePdfHexString(inner));
      }
    }

    const arrayTjMatches = block.match(/\[[\s\S]*?\]\s*TJ/g) ?? [];
    for (const arr of arrayTjMatches) {
      const literalItems = arr.match(/\((?:\\.|[^\\()])*\)/g) ?? [];
      const lineParts = literalItems.map((item) =>
        decodePdfLiteralString(item.slice(1, -1))
      );
      if (lineParts.length > 0) {
        parts.push(lineParts.join(""));
      }
    }
  }

  return normalizeExtractedText(parts.join("\n"));
}

/**
 * Pure-Node PDF text extractor supporting uncompressed and FlateDecode
 * content streams. Rejects encrypted PDFs and scanned PDFs without text.
 * Limitation: Complex multi-column table geometry is linearized as text.
 */
export class PdfDocumentParser implements DocumentParser {
  public readonly mimeTypes = ["application/pdf"] as const;

  public async parse(
    content: Buffer,
    limits: ParserLimits
  ): Promise<ParsedDocument> {
    if (content.length < 8 || !content.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new DocumentParsingError("Malformed PDF: missing %PDF- header");
    }

    const latin1 = content.toString("latin1");
    if (!latin1.includes("%%EOF") && !latin1.includes("endobj")) {
      throw new DocumentParsingError("Malformed or truncated PDF document");
    }

    if (/\/Encrypt\b/.test(latin1)) {
      throw new UnsupportedDocumentError(
        "Encrypted or password-protected PDFs are not supported"
      );
    }

    const pageMatches = latin1.match(/\/Type\s*\/Page(?!s)\b/g) ?? [];
    const pageCount = pageMatches.length;

    if (pageCount > limits.maxPdfPages) {
      throw new UnsupportedDocumentError(
        `PDF page count (${pageCount}) exceeds limit of ${limits.maxPdfPages} pages`
      );
    }

    const streamSections: ParsedDocumentSection[] = [];
    const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;
    let streamPageIdx = 0;

    while ((match = streamRegex.exec(latin1)) !== null) {
      const dict = match[1];
      const rawStream = Buffer.from(match[2], "latin1");

      let decodedStream: string;
      if (/\/FlateDecode\b/.test(dict)) {
        try {
          decodedStream = inflateSync(rawStream).toString("latin1");
        } catch {
          throw new DocumentParsingError(
            "Malformed PDF: failed to decompress FlateDecode stream"
          );
        }
      } else {
        decodedStream = rawStream.toString("latin1");
      }

      const extracted = extractTextOperators(decodedStream);
      if (extracted) {
        streamPageIdx++;
        streamSections.push({
          pageNumber: pageCount > 0 ? Math.min(streamPageIdx, pageCount) : null,
          heading: null,
          text: extracted,
        });
      }
    }

    const fullText = normalizeExtractedText(
      streamSections.map((s) => s.text).join("\n\n")
    );

    if (!fullText) {
      if (pageCount > 0) {
        throw new UnsupportedDocumentError(
          "Scanned or image-only PDFs without extractable text are not supported"
        );
      }
      throw new DocumentParsingError(
        "PDF document contains no extractable text"
      );
    }

    if (fullText.length > limits.maxExtractedChars) {
      throw new UnsupportedDocumentError(
        `Extracted PDF text exceeds limit of ${limits.maxExtractedChars} characters`
      );
    }

    return {
      text: fullText,
      sections: streamSections,
      pageCount: pageCount > 0 ? pageCount : null,
      warnings: [
        "PDF table layout is linearized; verify complex tabular figures against the source document.",
      ],
    };
  }
}

export const pdfDocumentParser = new PdfDocumentParser();


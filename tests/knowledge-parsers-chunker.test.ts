import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ValidationError } from "@/modules/authorization/authorization.errors";
import { chunkParsedDocument } from "@/modules/knowledge/chunking/chunker";
import {
  DocumentParsingError,
  UnsupportedDocumentError,
} from "@/modules/knowledge/knowledge.errors";
import { validateUploadPayload } from "@/modules/knowledge/knowledge.ingestion";
import { markdownDocumentParser } from "@/modules/knowledge/parsers/markdown.parser";
import { pdfDocumentParser } from "@/modules/knowledge/parsers/pdf.parser";
import { textDocumentParser } from "@/modules/knowledge/parsers/text.parser";
import { LocalDocumentStorage } from "@/modules/knowledge/storage/local-document-storage";

function buildSyntheticPdf(streamBody: string, compressed = false): Buffer {
  const bodyBuf = compressed
    ? deflateSync(Buffer.from(streamBody, "latin1"))
    : Buffer.from(streamBody, "latin1");
  const filter = compressed ? "/Filter /FlateDecode " : "";
  const header = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n4 0 obj\n<< ${filter}/Length ${bodyBuf.length} >>\nstream\n`;
  const footer = `\nendstream\nendobj\n%%EOF\n`;
  return Buffer.concat([
    Buffer.from(header, "latin1"),
    bodyBuf,
    Buffer.from(footer, "latin1"),
  ]);
}

describe("Knowledge parsers (TXT, Markdown, PDF)", () => {
  const defaultLimits = { maxExtractedChars: 50000, maxPdfPages: 10 };

  it("extracts plain text and markdown with headings", async () => {
    const txt = await textDocumentParser.parse(
      Buffer.from("Exit load is 1% within 365 days.\n\nNo lock-in.", "utf8"),
      defaultLimits
    );
    expect(txt.text).toContain("Exit load is 1%");

    const md = await markdownDocumentParser.parse(
      Buffer.from(
        "# Mutual Fund Disclosure\n\n## Exit Load\n1% if redeemed within 1 year.",
        "utf8"
      ),
      defaultLimits
    );
    expect(md.sections).toHaveLength(2);
    expect(md.sections[1]?.heading).toBe("Exit Load");
  });

  it("extracts uncompressed and FlateDecode synthetic PDFs", async () => {
    const plainPdf = buildSyntheticPdf(
      "BT /F1 12 Tf 72 720 Td (Artha Approved Disclosure) Tj ET",
      false
    );
    const parsedPlain = await pdfDocumentParser.parse(plainPdf, defaultLimits);
    expect(parsedPlain.text).toContain("Artha Approved Disclosure");
    expect(parsedPlain.pageCount).toBe(1);

    const flatePdf = buildSyntheticPdf(
      "BT /F1 12 Tf 72 720 Td [(Exit Load: ) (1%)] TJ ET",
      true
    );
    const parsedFlate = await pdfDocumentParser.parse(flatePdf, defaultLimits);
    expect(parsedFlate.text).toContain("Exit Load: 1%");
  });

  it("rejects empty, malformed, encrypted, and scanned PDFs", async () => {
    await expect(
      textDocumentParser.parse(Buffer.from(""), defaultLimits)
    ).rejects.toThrow(DocumentParsingError);

    await expect(
      pdfDocumentParser.parse(Buffer.from("not a pdf"), defaultLimits)
    ).rejects.toThrow(DocumentParsingError);

    const encryptedPdf = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n%%EOF",
      "latin1"
    );
    await expect(
      pdfDocumentParser.parse(encryptedPdf, defaultLimits)
    ).rejects.toThrow(UnsupportedDocumentError);

    const scannedPdf = buildSyntheticPdf("q 100 0 0 100 0 0 cm /Im1 Do Q", false);
    await expect(
      pdfDocumentParser.parse(scannedPdf, defaultLimits)
    ).rejects.toThrow(UnsupportedDocumentError);
  });

  it("enforces extracted text limits", async () => {
    await expect(
      textDocumentParser.parse(Buffer.from("A".repeat(200), "utf8"), {
        maxExtractedChars: 50,
        maxPdfPages: 10,
      })
    ).rejects.toThrow(UnsupportedDocumentError);
  });
});

describe("Deterministic chunker & local storage security", () => {
  it("chunks deterministically with stable indexes, overlap, and maxChunks enforcement", async () => {
    const parsed = await markdownDocumentParser.parse(
      Buffer.from(
        `# Policy\n\n${"Paragraph one sentence one. Paragraph one sentence two. ".repeat(10)}\n\n${"Paragraph two sentence one. ".repeat(10)}`,
        "utf8"
      ),
      { maxExtractedChars: 50000, maxPdfPages: 10 }
    );

    const run1 = chunkParsedDocument(parsed, {
      documentId: "doc-1",
      documentVersion: 1,
      maxChunkChars: 300,
      overlapChars: 50,
      maxChunks: 50,
    });
    const run2 = chunkParsedDocument(parsed, {
      documentId: "doc-1",
      documentVersion: 1,
      maxChunkChars: 300,
      overlapChars: 50,
      maxChunks: 50,
    });

    expect(run1).toEqual(run2);
    expect(run1.length).toBeGreaterThan(1);
    expect(run1.map((c) => c.chunkIndex)).toEqual(run1.map((_, i) => i));

    expect(() =>
      chunkParsedDocument(parsed, {
        documentId: "doc-1",
        documentVersion: 1,
        maxChunkChars: 200,
        overlapChars: 20,
        maxChunks: 1,
      })
    ).toThrow(UnsupportedDocumentError);
  });

  it("rejects path traversal and invalid upload payloads", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "artha-kb-"));
    try {
      const storage = new LocalDocumentStorage(() => dir);
      await expect(storage.read("../../etc/passwd")).rejects.toThrow(
        ValidationError
      );
      await expect(storage.read("/abs/path.txt")).rejects.toThrow(
        ValidationError
      );

      const savedKey = await storage.save({
        organizationId: "org-1",
        documentId: "doc-1",
        version: 1,
        extension: "txt",
        content: Buffer.from("hello"),
      });
      expect(savedKey).not.toContain("..");
      expect((await storage.read(savedKey)).toString("utf8")).toBe("hello");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }

    expect(() =>
      validateUploadPayload({
        filename: "script.exe",
        mimeType: "application/x-msdownload",
        buffer: Buffer.from("MZ"),
        maxBytes: 1024,
      })
    ).toThrow(UnsupportedDocumentError);

    expect(() =>
      validateUploadPayload({
        filename: "fake.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("not-a-pdf"),
        maxBytes: 1024,
      })
    ).toThrow(UnsupportedDocumentError);
  });
});


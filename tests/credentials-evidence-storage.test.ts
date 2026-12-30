import { afterEach, describe, expect, it } from "vitest";
import { validateUploadedFile } from "@/lib/file-validation";
import { ValidationError } from "@/modules/authorization/authorization.errors";
import { createCredentialSchema } from "@/modules/credentials/credential.schemas";
import { isCredentialCurrentlyEligible } from "@/modules/credentials/credential.service";
import { S3CompatibleDocumentStorage } from "@/modules/knowledge/storage/s3-document-storage";
import {
  getDocumentStorage,
  MockDocumentStorage,
  setTestDocumentStorage,
} from "@/modules/knowledge/storage/storage.registry";

function makeTinyPng(width = 16, height = 16): Buffer {
  const buf = Buffer.alloc(24);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR length + chunk type
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

describe("R2 Credentials, Evidence Validation & Private Object Storage", () => {
  afterEach(() => {
    setTestDocumentStorage(null);
  });

  it("preserves leading zeros in credential identifiers and checks controlled-clock expiry & revocation", () => {
    const parsed = createCredentialSchema.parse({
      credentialType: "amfi_arn",
      credentialIdentifier: "0012345",
      issuingAuthority: "AMFI",
      title: "AMFI Registered Mutual Fund Distributor",
      holderName: "Asha Mehta",
    });
    expect(parsed.credentialIdentifier).toBe("0012345");

    const now = new Date("2026-12-30T12:00:00Z");
    const future = new Date("2027-12-30T12:00:00Z");
    const past = new Date("2026-01-01T12:00:00Z");

    const baseCred = {
      id: "c1",
      organizationId: "o1",
      professionalId: "p1",
      credentialType: "amfi_arn" as const,
      currentDraftVersionId: null,
      approvedVersionId: "v1",
      lifecycleStatus: "active" as const,
      verificationStatus: "internally_approved" as const,
      publicVisibility: true,
      createdBy: "u1",
      revokedAt: null,
      revocationReason: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const activeVer = {
      id: "v1",
      organizationId: "o1",
      credentialId: "c1",
      versionNumber: 1,
      revision: 1,
      status: "approved" as const,
      credentialIdentifier: "0012345",
      issuingAuthority: "AMFI",
      title: "ARN",
      holderName: "Asha",
      issuedAt: past,
      expiresAt: future,
      contentHash: "h",
      createdBy: "u1",
      submittedBy: "u1",
      reviewedBy: "u2",
      reviewReason: null,
      verificationMethod: "internal_document_review",
      submittedAt: now,
      reviewedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    expect(isCredentialCurrentlyEligible(baseCred, activeVer, now)).toBe(true);
    expect(
      isCredentialCurrentlyEligible(
        baseCred,
        { ...activeVer, expiresAt: past },
        now
      )
    ).toBe(false);
    expect(
      isCredentialCurrentlyEligible(
        { ...baseCred, revokedAt: now },
        activeVer,
        now
      )
    ).toBe(false);
  });

  it("validates PDF and PNG magic bytes, rejects SVG/executables and oversized image dimensions", () => {
    const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "ascii");
    const validPdf = validateUploadedFile(pdf, {
      allowedMimes: ["application/pdf"],
      maxBytes: 1024 * 1024,
      declaredMimeType: "application/pdf",
    });
    expect(validPdf.extension).toBe("pdf");

    const png = makeTinyPng(120, 80);
    const validPng = validateUploadedFile(png, {
      allowedMimes: ["image/png"],
      maxBytes: 1024 * 1024,
      declaredMimeType: "image/png",
    });
    expect(validPng.widthPx).toBe(120);
    expect(validPng.heightPx).toBe(80);

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(() =>
      validateUploadedFile(svg, {
        allowedMimes: ["image/png", "image/jpeg"],
        maxBytes: 1024 * 1024,
      })
    ).toThrow(ValidationError);

    const hugePng = makeTinyPng(9000, 9000);
    expect(() =>
      validateUploadedFile(hugePng, {
        allowedMimes: ["image/png"],
        maxBytes: 1024 * 1024,
      })
    ).toThrow(ValidationError);
  });

  it("supports MockDocumentStorage in tests and validates S3 SigV4 configuration", async () => {
    const mock = new MockDocumentStorage();
    setTestDocumentStorage(mock);
    const storage = getDocumentStorage();
    const key = await storage.save({
      organizationId: "org-1",
      documentId: "cred-1",
      version: 1,
      extension: "pdf",
      content: Buffer.from("%PDF-1.4"),
    });
    expect(await storage.read(key)).toEqual(Buffer.from("%PDF-1.4"));

    const s3 = new S3CompatibleDocumentStorage();
    expect(s3.validateConfiguration().valid).toBe(false);
  });
});


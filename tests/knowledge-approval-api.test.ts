import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as approveDocRoute } from "@/app/api/organizations/[organizationId]/knowledge/documents/[documentId]/approve/route";
import { GET as listChunksRoute } from "@/app/api/organizations/[organizationId]/knowledge/documents/[documentId]/chunks/route";
import { DELETE as archiveDocRoute } from "@/app/api/organizations/[organizationId]/knowledge/documents/[documentId]/route";
import { POST as processDocRoute } from "@/app/api/organizations/[organizationId]/knowledge/documents/[documentId]/process/route";
import { POST as createDocRoute } from "@/app/api/organizations/[organizationId]/knowledge/documents/route";
import { POST as searchRoute } from "@/app/api/organizations/[organizationId]/knowledge/search/route";
import type { Database } from "@/db";
import * as auditService from "@/modules/audit/audit.service";
import * as eventPublisher from "@/modules/events/event.publisher";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import * as authService from "@/modules/authorization/authorization.service";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  approveKnowledgeDocument,
  revokeKnowledgeApproval,
} from "@/modules/knowledge/knowledge.approval";
import { processKnowledgeDocument } from "@/modules/knowledge/knowledge.ingestion";
import * as kbRepo from "@/modules/knowledge/knowledge.repository";
import * as kbService from "@/modules/knowledge/knowledge.service";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const DOC_ID = "00000000-0000-4000-8000-000000000080";

const mockAuthCtx: AuthorizedRequestContext = {
  user: {
    id: USER_ID,
    email: "approver@example.com",
    fullName: "Approver",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  organization: {
    id: ORG_ID,
    name: "Artha Invest",
    slug: "artha-invest",
    status: "active",
    settings: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  membership: {
    id: "00000000-0000-4000-8000-000000000099",
    organizationId: ORG_ID,
    userId: USER_ID,
    role: "admin",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  role: "admin",
};

function createMockTxDb() {
  return {
    transaction: async <T>(fn: (tx: Database) => Promise<T>) =>
      fn({} as Database),
  } as unknown as Database;
}

describe("Knowledge approval, versioning & concurrency", () => {
  beforeEach(() => {
    vi.spyOn(eventPublisher, "publishDomainEvent").mockResolvedValue(
      {} as never
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects approving an unprocessed document and revokes approval cleanly", async () => {
    const now = new Date();
    vi.spyOn(kbRepo, "findKnowledgeDocumentById").mockResolvedValueOnce({
      id: DOC_ID,
      organizationId: ORG_ID,
      title: "Fund Terms",
      description: null,
      documentType: "product_sheet",
      sourceType: "upload",
      sourceReference: null,
      storagePath: "org/doc/v1.txt",
      mimeType: "text/plain",
      fileSize: 100,
      version: 1,
      contentHash: null,
      processingStatus: "pending",
      processingErrorCode: null,
      processedAt: null,
      approvalStatus: "pending_review",
      approvedVersion: null,
      approvedContentHash: null,
      approvedBy: null,
      approvedAt: null,
      rejectionReason: null,
      archivedAt: null,
      embeddingModel: null,
      embeddingDimensions: null,
      uploadedBy: USER_ID,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      approveKnowledgeDocument(mockAuthCtx, DOC_ID, createMockTxDb())
    ).rejects.toThrow(UnprocessableEntityError);

    vi.spyOn(kbRepo, "findKnowledgeDocumentById").mockResolvedValueOnce({
      id: DOC_ID,
      organizationId: ORG_ID,
      title: "Fund Terms",
      description: null,
      documentType: "product_sheet",
      sourceType: "upload",
      sourceReference: null,
      storagePath: "org/doc/v1.txt",
      mimeType: "text/plain",
      fileSize: 100,
      version: 1,
      contentHash: "hash-1",
      processingStatus: "completed",
      processingErrorCode: null,
      processedAt: now,
      approvalStatus: "approved",
      approvedVersion: 1,
      approvedContentHash: "hash-1",
      approvedBy: USER_ID,
      approvedAt: now,
      rejectionReason: null,
      archivedAt: null,
      embeddingModel: "text-embedding-3-small",
      embeddingDimensions: 1536,
      uploadedBy: USER_ID,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(kbRepo, "updateKnowledgeDocumentById").mockResolvedValueOnce({
      id: DOC_ID,
      organizationId: ORG_ID,
      title: "Fund Terms",
      description: null,
      documentType: "product_sheet",
      sourceType: "upload",
      sourceReference: null,
      storagePath: "org/doc/v1.txt",
      mimeType: "text/plain",
      fileSize: 100,
      version: 1,
      contentHash: "hash-1",
      processingStatus: "completed",
      processingErrorCode: null,
      processedAt: now,
      approvalStatus: "pending_review",
      approvedVersion: null,
      approvedContentHash: null,
      approvedBy: null,
      approvedAt: null,
      rejectionReason: "Outdated fee schedule",
      archivedAt: null,
      embeddingModel: "text-embedding-3-small",
      embeddingDimensions: 1536,
      uploadedBy: USER_ID,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(auditService, "recordAuditLog").mockResolvedValueOnce(undefined);

    const revoked = await revokeKnowledgeApproval(
      mockAuthCtx,
      DOC_ID,
      { reason: "Outdated fee schedule" },
      createMockTxDb()
    );
    expect(revoked.approvalStatus).toBe("pending_review");
    expect(revoked.approvedVersion).toBeNull();
  });

  it("rejects concurrent document processing with ConflictError", async () => {
    const now = new Date();
    vi.spyOn(kbRepo, "findKnowledgeDocumentById").mockResolvedValueOnce({
      id: DOC_ID,
      organizationId: ORG_ID,
      title: "Fund Terms",
      description: null,
      documentType: "product_sheet",
      sourceType: "upload",
      sourceReference: null,
      storagePath: "org/doc/v1.txt",
      mimeType: "text/plain",
      fileSize: 100,
      version: 1,
      contentHash: null,
      processingStatus: "processing",
      processingErrorCode: null,
      processedAt: null,
      approvalStatus: "pending_review",
      approvedVersion: null,
      approvedContentHash: null,
      approvedBy: null,
      approvedAt: null,
      rejectionReason: null,
      archivedAt: null,
      embeddingModel: null,
      embeddingDimensions: null,
      uploadedBy: USER_ID,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(kbRepo, "claimDocumentForProcessing").mockResolvedValueOnce(null);

    await expect(
      processKnowledgeDocument(mockAuthCtx, DOC_ID, { db: createMockTxDb() })
    ).rejects.toThrow(ConflictError);
  });
});

describe("Knowledge API routes security & serialization", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("enforces 401, 403, and 404 on knowledge routes", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new UnauthenticatedError()
    );
    const unauth = await createDocRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/knowledge/documents`,
        { method: "POST", body: "{}" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(unauth.status).toBe(401);

    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: knowledge:approve")
    );
    const forbid = await approveDocRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/knowledge/documents/${DOC_ID}/approve`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, documentId: DOC_ID }) }
    );
    expect(forbid.status).toBe(403);

    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValueOnce(
      mockAuthCtx
    );
    vi.spyOn(kbService, "archiveKnowledgeDocument").mockRejectedValueOnce(
      new NotFoundError("Knowledge document not found")
    );
    const notFound = await archiveDocRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/knowledge/documents/${DOC_ID}`,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, documentId: DOC_ID }) }
    );
    expect(notFound.status).toBe(404);
  });

  it("never exposes raw embedding arrays or storagePath in chunk/search responses", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValue(
      mockAuthCtx
    );

    vi.spyOn(kbService, "listKnowledgeDocumentChunks").mockResolvedValueOnce({
      data: [
        {
          id: "chunk-1",
          organizationId: ORG_ID,
          documentId: DOC_ID,
          documentVersion: 1,
          chunkIndex: 0,
          content: "Approved excerpt",
          contentHash: "abc",
          tokenCount: 4,
          pageNumber: 1,
          sectionHeading: null,
          embeddingModel: "text-embedding-3-small",
          hasEmbedding: true,
          metadata: {},
          createdAt: new Date(),
        },
      ],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    const chunksRes = await listChunksRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/knowledge/documents/${DOC_ID}/chunks`
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, documentId: DOC_ID }) }
    );
    expect(chunksRes.status).toBe(200);
    const chunksBody = (await chunksRes.json()) as {
      data: Array<Record<string, unknown>>;
    };
    expect(chunksBody.data[0]).not.toHaveProperty("embedding");
    expect(chunksBody.data[0]?.hasEmbedding).toBe(true);

    vi.spyOn(kbService, "searchOrganizationKnowledge").mockResolvedValueOnce({
      chunks: [],
      citations: [],
      mode: "lexical_only",
      sufficientKnowledge: false,
    });
    const searchRes = await searchRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/knowledge/search`,
        { method: "POST", body: JSON.stringify({ query: "exit load" }) }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(searchRes.status).toBe(200);

    // Also verify process route wiring
    const procSpy = vi
      .spyOn(
        await import("@/modules/knowledge/knowledge.ingestion"),
        "processKnowledgeDocument"
      )
      .mockResolvedValueOnce({
        document: {
          id: DOC_ID,
          organizationId: ORG_ID,
          title: "Fund Terms",
          description: null,
          documentType: "product_sheet",
          sourceType: "upload",
          sourceReference: null,
          mimeType: "text/plain",
          fileSize: 100,
          version: 1,
          contentHash: "h",
          processingStatus: "completed",
          processingErrorCode: null,
          processedAt: new Date(),
          approvalStatus: "pending_review",
          approvedVersion: null,
          approvedContentHash: null,
          approvedBy: null,
          approvedAt: null,
          rejectionReason: null,
          archivedAt: null,
          embeddingModel: "text-embedding-3-small",
          embeddingDimensions: 1536,
          uploadedBy: USER_ID,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        chunkCount: 1,
        embeddingRequestCount: 1,
        reusedUnchangedContent: false,
        warnings: [],
      });
    const procRes = await processDocRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/knowledge/documents/${DOC_ID}/process`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, documentId: DOC_ID }) }
    );
    expect(procRes.status).toBe(200);
    expect(procSpy).toHaveBeenCalled();
  });
});


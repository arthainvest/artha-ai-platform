import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import * as auditService from "@/modules/audit/audit.service";
import * as eventPublisher from "@/modules/events/event.publisher";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import * as contactRepo from "@/modules/contacts/contact.repository";
import {
  normalizeEmail,
  normalizePhone,
  updateContactSchema,
} from "@/modules/contacts/contact.schemas";
import {
  archiveContact,
  createContact,
  getContactById,
  listContacts,
} from "@/modules/contacts/contact.service";
import * as orgRepo from "@/modules/organizations/organization.repository";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const CONTACT_ID = "00000000-0000-4000-8000-000000000030";

const mockContext: AuthorizedRequestContext = {
  user: {
    id: USER_ID,
    email: "advisor@example.com",
    fullName: "Advisor",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  organization: {
    id: ORG_ID,
    name: "Artha Org",
    slug: "artha-org",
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

describe("contact normalization and schema validation", () => {
  it("normalizes email and phone conservatively", () => {
    expect(normalizeEmail("  Riya.Sharma@Example.COM ")).toBe(
      "riya.sharma@example.com"
    );
    expect(normalizePhone(" +91 98765-43210 ")).toBe("+919876543210");
    expect(normalizePhone("(022) 2345 6789")).toBe("02223456789");
  });

  it("rejects immutable internal fields on PATCH", () => {
    const parsed = updateContactSchema.safeParse({
      firstName: "Updated",
      organizationId: ORG_ID,
    });
    expect(parsed.success).toBe(false);
  });
});

describe("contact service", () => {
  beforeEach(() => {
    vi.spyOn(eventPublisher, "publishDomainEvent").mockResolvedValue(
      {} as never
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates contact, normalizes email, emits duplicate warnings, and writes audit log", async () => {
    const db = createMockTxDb();
    const now = new Date();

    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000088",
      organizationId: ORG_ID,
      userId: USER_ID,
      role: "agent",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(contactRepo, "findPotentialDuplicateContacts").mockResolvedValueOnce(
      [
        {
          id: "00000000-0000-4000-8000-000000000031",
          organizationId: ORG_ID,
          firstName: "Existing",
          lastName: "Family",
          email: "shared@example.com",
          phone: null,
          source: "manual",
          lifecycleStatus: "prospect",
          assignedUserId: null,
          metadata: {},
          createdAt: now,
          updatedAt: now,
        },
      ]
    );

    vi.spyOn(contactRepo, "insertContact").mockResolvedValueOnce({
      id: CONTACT_ID,
      organizationId: ORG_ID,
      firstName: "Aarav",
      lastName: "Mehta",
      email: "shared@example.com",
      phone: "+919876543210",
      source: "website",
      lifecycleStatus: "prospect",
      assignedUserId: USER_ID,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    });

    const auditSpy = vi
      .spyOn(auditService, "recordAuditLog")
      .mockResolvedValueOnce(undefined);

    const result = await createContact(
      mockContext,
      {
        firstName: "Aarav",
        lastName: "Mehta",
        email: "SHARED@Example.com",
        phone: "+91 98765-43210",
        source: "website",
        assignedUserId: USER_ID,
      },
      db
    );

    expect(result.contact.email).toBe("shared@example.com");
    expect(result.duplicateWarnings).toHaveLength(1);
    expect(result.duplicateWarnings[0]?.matchReason).toBe("email");
    expect(auditSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        organizationId: ORG_ID,
        actorUserId: USER_ID,
        action: "contact_created",
        resourceId: CONTACT_ID,
      })
    );
  });

  it("rejects assigning contact to a user outside the organization", async () => {
    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce(null);

    await expect(
      createContact(
        mockContext,
        {
          firstName: "Aarav",
          assignedUserId: "00000000-0000-4000-8000-000000000999",
        },
        createMockTxDb()
      )
    ).rejects.toThrow(ValidationError);
  });

  it("returns NotFoundError when contact belongs to another organization", async () => {
    vi.spyOn(contactRepo, "findContactById").mockResolvedValueOnce(null);

    await expect(
      getContactById(mockContext, CONTACT_ID, {} as Database)
    ).rejects.toThrow(NotFoundError);
  });

  it("archives contact instead of hard-deleting and writes audit log", async () => {
    const now = new Date();
    vi.spyOn(contactRepo, "findContactById").mockResolvedValueOnce({
      id: CONTACT_ID,
      organizationId: ORG_ID,
      firstName: "Aarav",
      lastName: null,
      email: null,
      phone: null,
      source: "manual",
      lifecycleStatus: "lead",
      assignedUserId: null,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(contactRepo, "updateContactById").mockResolvedValueOnce({
      id: CONTACT_ID,
      organizationId: ORG_ID,
      firstName: "Aarav",
      lastName: null,
      email: null,
      phone: null,
      source: "manual",
      lifecycleStatus: "archived",
      assignedUserId: null,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    });

    const auditSpy = vi
      .spyOn(auditService, "recordAuditLog")
      .mockResolvedValueOnce(undefined);

    const archived = await archiveContact(
      mockContext,
      CONTACT_ID,
      createMockTxDb()
    );

    expect(archived.lifecycleStatus).toBe("archived");
    expect(auditSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "contact_archived",
        resourceId: CONTACT_ID,
      })
    );
  });

  it("paginates contact listing cleanly", async () => {
    vi.spyOn(contactRepo, "listContactsPaginated").mockResolvedValueOnce({
      rows: [],
      total: 45,
    });

    const res = await listContacts(
      mockContext,
      { page: "2", limit: "20" },
      {} as Database
    );

    expect(res.pagination).toEqual({
      page: 2,
      limit: 20,
      total: 45,
      totalPages: 3,
    });
  });
});


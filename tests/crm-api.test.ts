import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GET as getContact,
  DELETE as deleteContact,
} from "@/app/api/organizations/[organizationId]/contacts/[contactId]/route";
import {
  GET as listContactsRoute,
  POST as createContactRoute,
} from "@/app/api/organizations/[organizationId]/contacts/route";
import {
  GET as listActivitiesRoute,
  POST as addActivityRoute,
} from "@/app/api/organizations/[organizationId]/leads/[leadId]/activities/route";
import { POST as assignLeadRoute } from "@/app/api/organizations/[organizationId]/leads/[leadId]/assign/route";
import { POST as statusLeadRoute } from "@/app/api/organizations/[organizationId]/leads/[leadId]/status/route";
import { POST as createLeadRoute } from "@/app/api/organizations/[organizationId]/leads/route";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import * as authService from "@/modules/authorization/authorization.service";
import * as activityService from "@/modules/activities/activity.service";
import * as contactService from "@/modules/contacts/contact.service";
import * as leadService from "@/modules/leads/lead.service";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const CONTACT_ID = "00000000-0000-4000-8000-000000000030";
const LEAD_ID = "00000000-0000-4000-8000-000000000040";

const mockAuthCtx = {
  user: {
    id: "00000000-0000-4000-8000-000000000020",
    email: "advisor@example.com",
    fullName: "Advisor",
    status: "active" as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  organization: {
    id: ORG_ID,
    name: "Artha Org",
    slug: "artha-org",
    status: "active" as const,
    settings: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  membership: {
    id: "00000000-0000-4000-8000-000000000099",
    organizationId: ORG_ID,
    userId: "00000000-0000-4000-8000-000000000020",
    role: "admin" as const,
    status: "active" as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  role: "admin" as const,
};

describe("CRM API route handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated on GET contacts", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new UnauthenticatedError()
    );

    const res = await listContactsRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/contacts`),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 when viewer attempts POST contacts", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: contacts:create")
    );

    const res = await createContactRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/contacts`, {
        method: "POST",
        body: JSON.stringify({ firstName: "Aarav" }),
      }),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(res.status).toBe(403);
  });

  it("returns 400 on malformed JSON body", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValueOnce(
      mockAuthCtx
    );

    const res = await createContactRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/contacts`, {
        method: "POST",
        body: "{invalid-json",
      }),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(res.status).toBe(400);
  });

  it("returns 201 on POST contacts and 200 on DELETE archive", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValue(
      mockAuthCtx
    );
    vi.spyOn(contactService, "createContact").mockResolvedValueOnce({
      contact: {
        id: CONTACT_ID,
        organizationId: ORG_ID,
        firstName: "Aarav",
        lastName: null,
        email: null,
        phone: null,
        source: "manual",
        lifecycleStatus: "prospect",
        assignedUserId: null,
        metadata: {},
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      duplicateWarnings: [],
    });

    const createRes = await createContactRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/contacts`, {
        method: "POST",
        body: JSON.stringify({ firstName: "Aarav" }),
      }),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(createRes.status).toBe(201);

    vi.spyOn(contactService, "archiveContact").mockResolvedValueOnce({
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
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const deleteRes = await deleteContact(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/contacts/${CONTACT_ID}`,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, contactId: CONTACT_ID }) }
    );
    expect(deleteRes.status).toBe(200);
  });

  it("returns 404 when cross-tenant contact is requested", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValueOnce(
      mockAuthCtx
    );
    vi.spyOn(contactService, "getContactById").mockRejectedValueOnce(
      new NotFoundError("Contact not found")
    );

    const res = await getContact(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/contacts/${CONTACT_ID}`
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, contactId: CONTACT_ID }) }
    );
    expect(res.status).toBe(404);
  });

  it("returns 422 on invalid lead status transition and 201 on activity note", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValue(
      mockAuthCtx
    );
    vi.spyOn(leadService, "changeLeadStatus").mockRejectedValueOnce(
      new UnprocessableEntityError("Invalid lead status transition")
    );

    const statusRes = await statusLeadRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/leads/${LEAD_ID}/status`,
        {
          method: "POST",
          body: JSON.stringify({ status: "converted" }),
        }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, leadId: LEAD_ID }) }
    );
    expect(statusRes.status).toBe(422);

    vi.spyOn(activityService, "addLeadNoteActivity").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000050",
      organizationId: ORG_ID,
      leadId: LEAD_ID,
      actorUserId: mockAuthCtx.user.id,
      activityType: "note_added",
      description: "Spoke with prospect",
      metadata: {},
      createdAt: new Date(),
    });

    const actRes = await addActivityRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/leads/${LEAD_ID}/activities`,
        {
          method: "POST",
          body: JSON.stringify({ description: "Spoke with prospect" }),
        }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, leadId: LEAD_ID }) }
    );
    expect(actRes.status).toBe(201);
  });

  it("verifies POST leads, POST assign, and GET activities", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValue(
      mockAuthCtx
    );
    vi.spyOn(leadService, "createLead").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      title: "New Lead",
      description: null,
      status: "new",
      priority: "medium",
      source: "manual",
      assignedUserId: null,
      productInterest: null,
      budgetMin: null,
      budgetMax: null,
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const createLeadRes = await createLeadRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/leads`, {
        method: "POST",
        body: JSON.stringify({ contactId: CONTACT_ID, title: "New Lead" }),
      }),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(createLeadRes.status).toBe(201);

    vi.spyOn(leadService, "assignLead").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      title: "New Lead",
      description: null,
      status: "new",
      priority: "medium",
      source: "manual",
      assignedUserId: mockAuthCtx.user.id,
      productInterest: null,
      budgetMin: null,
      budgetMax: null,
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const assignRes = await assignLeadRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/leads/${LEAD_ID}/assign`,
        {
          method: "POST",
          body: JSON.stringify({ assignedUserId: mockAuthCtx.user.id }),
        }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, leadId: LEAD_ID }) }
    );
    expect(assignRes.status).toBe(200);

    vi.spyOn(activityService, "listLeadActivities").mockResolvedValueOnce({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });

    const listActRes = await listActivitiesRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/leads/${LEAD_ID}/activities`
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, leadId: LEAD_ID }) }
    );
    expect(listActRes.status).toBe(200);
  });
});


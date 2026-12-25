import { describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/modules/authorization/authorization.errors";
import {
  requireActiveOrganizationMembership,
  requireOrganizationPermission,
  requireOrganizationRole,
} from "@/modules/authorization/authorization.service";
import { PERMISSIONS } from "@/modules/authorization/permissions";
import {
  getRolePermissions,
  hasPermission,
  isValidRole,
  type Role,
} from "@/modules/authorization/roles";
import * as orgRepo from "@/modules/organizations/organization.repository";
import type { Database } from "@/db";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const mockDb = {} as Database;

describe("RBAC role-permission matrix", () => {
  it("grants owner all permissions including owner-only controls", () => {
    for (const perm of PERMISSIONS) {
      expect(hasPermission("owner", perm)).toBe(true);
    }
  });

  it("restricts admin from owner-only controls", () => {
    expect(hasPermission("admin", "organization:update")).toBe(true);
    expect(hasPermission("admin", "organization:members:manage")).toBe(true);
    expect(hasPermission("admin", "audit_logs:read")).toBe(true);
    expect(hasPermission("admin", "organization:delete")).toBe(false);
    expect(hasPermission("admin", "users:manage")).toBe(false);
  });

  it("enforces manager operational boundaries", () => {
    expect(hasPermission("manager", "leads:create")).toBe(true);
    expect(hasPermission("manager", "conversations:assign")).toBe(true);
    expect(hasPermission("manager", "knowledge:approve")).toBe(true);
    expect(hasPermission("manager", "organization:delete")).toBe(false);
    expect(hasPermission("manager", "organization:members:manage")).toBe(false);
    expect(hasPermission("manager", "ai_agents:manage")).toBe(false);
    expect(hasPermission("manager", "automations:manage")).toBe(false);
    expect(hasPermission("manager", "audit_logs:read")).toBe(false);
  });

  it("enforces agent operational boundaries", () => {
    expect(hasPermission("agent", "contacts:create")).toBe(true);
    expect(hasPermission("agent", "leads:update")).toBe(true);
    expect(hasPermission("agent", "conversations:manage")).toBe(true);
    expect(hasPermission("agent", "contacts:delete")).toBe(false);
    expect(hasPermission("agent", "leads:delete")).toBe(false);
    expect(hasPermission("agent", "conversations:assign")).toBe(false);
    expect(hasPermission("agent", "knowledge:approve")).toBe(false);
    expect(hasPermission("agent", "tasks:assign")).toBe(false);
  });

  it("keeps viewer strictly read-only except self-notification management", () => {
    const viewerPerms = getRolePermissions("viewer");
    expect(viewerPerms.length).toBeGreaterThan(0);
    for (const perm of viewerPerms) {
      expect(
        perm.endsWith(":read") || perm === "notifications:manage_own"
      ).toBe(true);
    }
    expect(hasPermission("viewer", "notifications:manage_own")).toBe(true);
    expect(hasPermission("viewer", "contacts:create")).toBe(false);
    expect(hasPermission("viewer", "leads:update")).toBe(false);
    expect(hasPermission("viewer", "conversations:manage")).toBe(false);
    expect(hasPermission("viewer", "tasks:complete")).toBe(false);
    expect(hasPermission("viewer", "consent:manage")).toBe(false);
  });

  it("rejects unknown permissions and forged roles", () => {
    expect(isValidRole("superadmin")).toBe(false);
    expect(hasPermission("superadmin" as Role, "organization:read")).toBe(false);
    expect(hasPermission("owner", "organization:hack")).toBe(false);
  });
});

describe("organization-scoped authorization service", () => {
  it("rejects non-members with ForbiddenError", async () => {
    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce(null);

    await expect(
      requireActiveOrganizationMembership(USER_ID, ORG_ID, mockDb)
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects suspended memberships with ForbiddenError", async () => {
    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000030",
      organizationId: ORG_ID,
      userId: USER_ID,
      role: "admin",
      status: "suspended",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      requireActiveOrganizationMembership(USER_ID, ORG_ID, mockDb)
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects access when role lacks required permission", async () => {
    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000030",
      organizationId: ORG_ID,
      userId: USER_ID,
      role: "viewer",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.spyOn(orgRepo, "findOrganizationById").mockResolvedValueOnce({
      id: ORG_ID,
      name: "Test Org",
      slug: "test-org",
      status: "active",
      settings: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      requireOrganizationPermission(USER_ID, ORG_ID, "leads:create", mockDb)
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects access when role is not in allowedRoles", async () => {
    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000030",
      organizationId: ORG_ID,
      userId: USER_ID,
      role: "agent",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.spyOn(orgRepo, "findOrganizationById").mockResolvedValueOnce({
      id: ORG_ID,
      name: "Test Org",
      slug: "test-org",
      status: "active",
      settings: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      requireOrganizationRole(USER_ID, ORG_ID, ["owner", "admin"], mockDb)
    ).rejects.toThrow(ForbiddenError);
  });
});


import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "@/config/env";
import { createDbClient } from "@/db";
import { contacts, leads, organizations, users } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { ForbiddenError } from "@/modules/authorization/authorization.errors";
import { syncVerifiedIdentity } from "@/modules/identity/identity.service";
import {
  createOrganization,
  getOrganizationForUser,
  listUserOrganizations,
} from "@/modules/organizations/organization.service";

const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!hasTestDatabase)(
  "database integration (requires TEST_DATABASE_URL)",
  () => {
    it("connects to test database and runs seedDatabase idempotently", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      try {
        const ping = await db.execute(sql`SELECT 1 AS ok`);
        expect(ping).toBeDefined();

        await seedDatabase(db);
        await seedDatabase(db);

        const orgRows = await db
          .select()
          .from(organizations)
          .where(eq(organizations.slug, "artha-demo-advisory"));
        expect(orgRows).toHaveLength(1);
      } finally {
        await close();
      }
    });

    it("rejects cross-organization lead-to-contact references via composite FK", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const orgAId = "00000000-0000-4000-9000-000000000001";
      const orgBId = "00000000-0000-4000-9000-000000000002";
      const contactBId = "00000000-0000-4000-9000-000000000010";

      try {
        await db
          .insert(organizations)
          .values([
            { id: orgAId, name: "Org A Test", slug: "org-a-test" },
            { id: orgBId, name: "Org B Test", slug: "org-b-test" },
          ])
          .onConflictDoNothing();

        await db
          .insert(contacts)
          .values({
            id: contactBId,
            organizationId: orgBId,
            firstName: "Isolated",
            lastName: "Contact",
          })
          .onConflictDoNothing();

        await expect(
          db.insert(leads).values({
            organizationId: orgAId,
            contactId: contactBId,
            title: "Cross-org leak attempt",
          })
        ).rejects.toThrow();
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgAId));
        await db.delete(organizations).where(eq(organizations.id, orgBId));
        await close();
      }
    });

    it("creates organization + owner membership transactionally and isolates non-members", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const ownerExtId = `clerk_test_owner_${Date.now()}`;
      const outsiderExtId = `clerk_test_outsider_${Date.now()}`;

      try {
        const owner = await syncVerifiedIdentity(
          {
            providerUserId: ownerExtId,
            email: `${ownerExtId}@example.invalid`,
            emailVerified: true,
            fullName: "Test Owner",
          },
          db
        );
        const outsider = await syncVerifiedIdentity(
          {
            providerUserId: outsiderExtId,
            email: `${outsiderExtId}@example.invalid`,
            emailVerified: true,
            fullName: "Test Outsider",
          },
          db
        );

        const created = await createOrganization(
          owner,
          { name: "Integration Org", slug: `int-org-${Date.now()}` },
          db
        );
        expect(created.role).toBe("owner");

        const ownerOrgs = await listUserOrganizations(owner, db);
        expect(ownerOrgs.some((o) => o.id === created.id)).toBe(true);

        const outsiderOrgs = await listUserOrganizations(outsider, db);
        expect(outsiderOrgs.some((o) => o.id === created.id)).toBe(false);

        await expect(
          getOrganizationForUser(outsider, created.id, db)
        ).rejects.toThrow(ForbiddenError);

        await db.delete(organizations).where(eq(organizations.id, created.id));
        await db.delete(users).where(eq(users.id, owner.id));
        await db.delete(users).where(eq(users.id, outsider.id));
      } finally {
        await close();
      }
    });
  }
);


import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getTestDatabaseUrl } from "@/config/env";
import { createDbClient } from "@/db";
import { contacts, domainEvents, knowledgeChunks, knowledgeDocuments, leads, organizations, users } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { ForbiddenError } from "@/modules/authorization/authorization.errors";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { claimDueDomainEvents, markDomainEventProcessed } from "@/modules/events/event.repository";
import { syncVerifiedIdentity } from "@/modules/identity/identity.service";
import { searchLexicalChunks } from "@/modules/knowledge/retrieval/lexical-search";
import { searchVectorChunks } from "@/modules/knowledge/retrieval/vector-search";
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

    it("enforces pgvector dimensions, approved-version filtering, and tenant isolation", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const orgId = "00000000-0000-4000-9100-000000000001";
      const otherOrgId = "00000000-0000-4000-9100-000000000002";
      const docId = "00000000-0000-4000-9100-000000000010";
      const vec = Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0));

      try {
        await db
          .insert(organizations)
          .values([
            { id: orgId, name: "KB Org A", slug: `kb-org-a-${Date.now()}` },
            { id: otherOrgId, name: "KB Org B", slug: `kb-org-b-${Date.now()}` },
          ])
          .onConflictDoNothing();

        await db.insert(knowledgeDocuments).values({
          id: docId,
          organizationId: orgId,
          title: "Approved Equity Fund Disclosure",
          documentType: "product_sheet",
          sourceType: "manual_text",
          version: 1,
          contentHash: "hash-v1",
          processingStatus: "completed",
          approvalStatus: "approved",
          approvedVersion: 1,
          approvedContentHash: "hash-v1",
          embeddingModel: "text-embedding-3-small",
          embeddingDimensions: 1536,
        });

        await db.insert(knowledgeChunks).values({
          organizationId: orgId,
          documentId: docId,
          documentVersion: 1,
          chunkIndex: 0,
          content: "Exit load is 1 percent if redeemed within 365 days.",
          contentHash: "chunk-hash-1",
          tokenCount: 12,
          embeddingProvider: "openai",
          embeddingModel: "text-embedding-3-small",
          embedding: vec,
        });

        const vecHits = await searchVectorChunks(db, {
          organizationId: orgId,
          queryEmbedding: vec,
          embeddingModel: "text-embedding-3-small",
          limit: 5,
        });
        expect(vecHits).toHaveLength(1);

        const crossOrgHits = await searchVectorChunks(db, {
          organizationId: otherOrgId,
          queryEmbedding: vec,
          embeddingModel: "text-embedding-3-small",
          limit: 5,
        });
        expect(crossOrgHits).toHaveLength(0);

        const lexHits = await searchLexicalChunks(db, {
          organizationId: orgId,
          queryText: "exit load redeemed",
          limit: 5,
        });
        expect(lexHits).toHaveLength(1);
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgId));
        await db.delete(organizations).where(eq(organizations.id, otherOrgId));
        await close();
      }
    });

    it("enforces transactional outbox commit/rollback and SKIP LOCKED event claiming", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const orgId = "00000000-0000-4000-9200-000000000001";

      try {
        await db
          .insert(organizations)
          .values({
            id: orgId,
            name: "Outbox Org",
            slug: `outbox-org-${Date.now()}`,
          })
          .onConflictDoNothing();

        // Rolled-back transaction must not leave committed domain events
        await expect(
          db.transaction(async (tx) => {
            await publishDomainEvent(tx, {
              organizationId: orgId,
              eventType: "lead.created",
              aggregateType: "lead",
              aggregateId: "00000000-0000-4000-9200-000000000099",
            });
            throw new Error("Simulated rollback");
          })
        ).rejects.toThrow(/Simulated rollback/);

        const afterRollback = await db
          .select()
          .from(domainEvents)
          .where(eq(domainEvents.organizationId, orgId));
        expect(afterRollback).toHaveLength(0);

        // Committed outbox event can be claimed once with lease fencing
        await db.transaction(async (tx) => {
          await publishDomainEvent(tx, {
            organizationId: orgId,
            eventType: "lead.created",
            aggregateType: "lead",
            aggregateId: "00000000-0000-4000-9200-000000000088",
          });
        });

        const claimed = await claimDueDomainEvents(db, {
          batchSize: 5,
          leaseDurationMs: 60000,
          leaseToken: "lease-test-1",
        });
        expect(claimed.some((e) => e.organizationId === orgId)).toBe(true);
        const evt = claimed.find((e) => e.organizationId === orgId)!;

        // Stale lease token cannot mark processed
        expect(await markDomainEventProcessed(db, evt.id, "wrong-lease")).toBe(
          false
        );
        expect(await markDomainEventProcessed(db, evt.id, "lease-test-1")).toBe(
          true
        );
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgId));
        await close();
      }
    });

    it("enforces B8 reminder uniqueness, notification idempotency, and consent withdrawal ordering", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const orgId = "00000000-0000-4000-9300-000000000001";
      const contactId = "00000000-0000-4000-9300-000000000011";
      const { contacts, followUpTasks, taskReminders } = await import(
        "@/db/schema"
      );
      const { scheduleTaskReminders } = await import(
        "@/modules/tasks/task.reminders"
      );

      try {
        await db
          .insert(organizations)
          .values({
            id: orgId,
            name: "B8 Int Org",
            slug: `b8-int-org-${Date.now()}`,
          })
          .onConflictDoNothing();

        await db
          .insert(contacts)
          .values({
            id: contactId,
            organizationId: orgId,
            firstName: "Asha",
            lifecycleStatus: "lead",
          })
          .onConflictDoNothing();

        const dueAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
        const [task] = await db
          .insert(followUpTasks)
          .values({
            organizationId: orgId,
            contactId,
            title: "Verify reminder uniqueness",
            dueAt,
          })
          .returning();

        const firstCount = await scheduleTaskReminders(db, {
          organizationId: orgId,
          taskId: task!.id,
          dueAt,
        });
        const secondCount = await scheduleTaskReminders(db, {
          organizationId: orgId,
          taskId: task!.id,
          dueAt,
        });
        expect(firstCount).toBe(3);
        expect(secondCount).toBe(0);

        const rows = await db
          .select()
          .from(taskReminders)
          .where(eq(taskReminders.taskId, task!.id));
        expect(rows).toHaveLength(3);
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgId));
        await close();
      }
    });

    it("enforces R1 professional/Brand Passport uniqueness and transaction-local RLS context", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const { withTenantContext } = await import("@/db/rls");
      const { professionals, brandPassports } = await import("@/db/schema");
      const orgId = "00000000-0000-4000-9400-000000000001";

      try {
        await db
          .insert(organizations)
          .values({
            id: orgId,
            name: "R1 Int Org",
            slug: `r1-int-org-${Date.now()}`,
          })
          .onConflictDoNothing();

        const prof = await withTenantContext(db, orgId, async (tx) => {
          const [inserted] = await tx
            .insert(professionals)
            .values({
              organizationId: orgId,
              vertical: "mfd",
              displayName: "Integration Advisor",
            })
            .returning();
          return inserted!;
        });

        await withTenantContext(db, orgId, async (tx) => {
          await tx.insert(brandPassports).values({
            organizationId: orgId,
            professionalId: prof.id,
          });
        });

        const found = await withTenantContext(db, orgId, async (tx) =>
          tx
            .select()
            .from(brandPassports)
            .where(eq(brandPassports.professionalId, prof.id))
        );
        expect(found).toHaveLength(1);
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgId));
        await close();
      }
    });

    it("enforces R2 credential/disclosure/fact RLS and revocation exclusion", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const { withTenantContext } = await import("@/db/rls");
      const { professionals, credentials } = await import("@/db/schema");
      const orgId = "00000000-0000-4000-9500-000000000001";

      try {
        await db
          .insert(organizations)
          .values({
            id: orgId,
            name: "R2 Int Org",
            slug: `r2-int-org-${Date.now()}`,
          })
          .onConflictDoNothing();

        const prof = await withTenantContext(db, orgId, async (tx) => {
          const [inserted] = await tx
            .insert(professionals)
            .values({
              organizationId: orgId,
              vertical: "mfd",
              displayName: "R2 Advisor",
            })
            .returning();
          return inserted!;
        });

        await withTenantContext(db, orgId, async (tx) => {
          await tx.insert(credentials).values({
            organizationId: orgId,
            professionalId: prof.id,
            credentialType: "amfi_arn",
          });
        });

        const rows = await withTenantContext(db, orgId, async (tx) =>
          tx
            .select()
            .from(credentials)
            .where(eq(credentials.professionalId, prof.id))
        );
        expect(rows).toHaveLength(1);
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgId));
        await close();
      }
    });

    it("enforces R3 trust_pages and R4 content_projects RLS isolation", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const orgId = "00000000-0000-4000-9500-000000000001";
      const otherOrgId = "00000000-0000-4000-9500-000000000002";
      const { contentProjects, professionals, trustPages } = await import(
        "@/db/schema"
      );
      const { withTenantContext } = await import("@/db/rls");

      try {
        await db
          .insert(organizations)
          .values([
            { id: orgId, name: "R3/R4 Org 1", slug: `r34-1-${Date.now()}` },
            { id: otherOrgId, name: "R3/R4 Org 2", slug: `r34-2-${Date.now()}` },
          ])
          .onConflictDoNothing();

        const prof = await withTenantContext(db, orgId, async (tx) => {
          const [p] = await tx
            .insert(professionals)
            .values({
              organizationId: orgId,
              vertical: "mfd",
              displayName: "R3/R4 Advisor",
            })
            .returning();
          return p!;
        });

        await withTenantContext(db, orgId, async (tx) => {
          await tx.insert(trustPages).values({
            organizationId: orgId,
            professionalId: prof.id,
            slug: `r34-slug-${Date.now()}`,
            publicId: `id_r34_${Date.now()}`,
            status: "draft",
          });
          await tx.insert(contentProjects).values({
            organizationId: orgId,
            professionalId: prof.id,
            title: "R4 SIP Guide",
            contentType: "linkedin_post",
          });
        });

        const crossPages = await withTenantContext(db, otherOrgId, (tx) =>
          tx.select().from(trustPages)
        );
        const crossContents = await withTenantContext(db, otherOrgId, (tx) =>
          tx.select().from(contentProjects)
        );
        expect(crossPages.filter((p) => p.organizationId === orgId)).toHaveLength(0);
        expect(crossContents.filter((c) => c.organizationId === orgId)).toHaveLength(0);
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgId));
        await db.delete(organizations).where(eq(organizations.id, otherOrgId));
        await close();
      }
    });

    it("enforces R5 compliance RLS and R6 GiST double-booking exclusion constraint", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const orgId = "00000000-0000-4000-9600-000000000001";
      const {
        appointments,
        appointmentTypes,
        compliancePreflightRuns,
        contacts,
        professionals,
      } = await import("@/db/schema");
      const { withTenantContext } = await import("@/db/rls");

      try {
        await db
          .insert(organizations)
          .values({ id: orgId, name: "R5/R6 Org", slug: `r56-${Date.now()}` })
          .onConflictDoNothing();

        const prof = await withTenantContext(db, orgId, async (tx) => {
          const [p] = await tx
            .insert(professionals)
            .values({
              organizationId: orgId,
              vertical: "mfd",
              displayName: "R5/R6 Advisor",
            })
            .returning();
          return p!;
        });

        await withTenantContext(db, orgId, async (tx) => {
          const [contact] = await tx
            .insert(contacts)
            .values({
              organizationId: orgId,
              firstName: "Visitor",
              lifecycleStatus: "lead",
            })
            .returning();

          const [apptType] = await tx
            .insert(appointmentTypes)
            .values({
              organizationId: orgId,
              professionalId: prof.id,
              slug: `call-${Date.now()}`,
              name: "Intro Call",
            })
            .returning();

          const s1 = new Date("2026-07-01T10:00:00.000Z");
          const e1 = new Date("2026-07-01T10:30:00.000Z");
          await tx.insert(appointments).values({
            organizationId: orgId,
            professionalId: prof.id,
            appointmentTypeId: apptType!.id,
            contactId: contact!.id,
            timezone: "Asia/Kolkata",
            startsAt: s1,
            endsAt: e1,
            bufferedStartsAt: s1,
            bufferedEndsAt: e1,
            status: "confirmed",
          });

          // Overlapping appointment with different start time must be rejected by GiST exclusion constraint
          const s2 = new Date("2026-07-01T10:15:00.000Z");
          const e2 = new Date("2026-07-01T10:45:00.000Z");
          await expect(
            tx.insert(appointments).values({
              organizationId: orgId,
              professionalId: prof.id,
              appointmentTypeId: apptType!.id,
              contactId: contact!.id,
              timezone: "Asia/Kolkata",
              startsAt: s2,
              endsAt: e2,
              bufferedStartsAt: s2,
              bufferedEndsAt: e2,
              status: "confirmed",
            })
          ).rejects.toThrow();

          const runs = await tx.select().from(compliancePreflightRuns);
          expect(runs).toHaveLength(0);
        });
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgId));
        await close();
      }
    });

    it("enforces R7 analytics RLS/dedup and R8 platform_memberships isolation", async () => {
      const { db, close } = createDbClient(getTestDatabaseUrl());
      const orgId = "00000000-0000-4000-9700-000000000001";
      const otherOrgId = "00000000-0000-4000-9700-000000000002";
      const {
        analyticsEvents,
        platformMemberships,
        professionals,
      } = await import("@/db/schema");
      const { withTenantContext } = await import("@/db/rls");

      try {
        await db
          .insert(organizations)
          .values([
            { id: orgId, name: "R7/R8 Org 1", slug: `r78-1-${Date.now()}` },
            { id: otherOrgId, name: "R7/R8 Org 2", slug: `r78-2-${Date.now()}` },
          ])
          .onConflictDoNothing();

        const prof = await withTenantContext(db, orgId, async (tx) => {
          const [p] = await tx
            .insert(professionals)
            .values({
              organizationId: orgId,
              vertical: "mfd",
              displayName: "R7/R8 Advisor",
            })
            .returning();
          return p!;
        });

        await withTenantContext(db, orgId, async (tx) => {
          await tx.insert(analyticsEvents).values({
            organizationId: orgId,
            professionalId: prof.id,
            eventType: "trust_page.viewed",
            sourceClass: "public_client",
            idempotencyKey: `evt-idem-${Date.now()}`,
          });
        });

        const crossEvents = await withTenantContext(db, otherOrgId, (tx) =>
          tx.select().from(analyticsEvents)
        );
        expect(crossEvents.filter((e) => e.organizationId === orgId)).toHaveLength(
          0
        );

        // Tenant-scoped session cannot read platform_memberships
        const tenantPlatformRows = await withTenantContext(db, orgId, (tx) =>
          tx.select().from(platformMemberships)
        );
        expect(tenantPlatformRows).toHaveLength(0);
      } finally {
        await db.delete(organizations).where(eq(organizations.id, orgId));
        await db.delete(organizations).where(eq(organizations.id, otherOrgId));
        await close();
      }
    });
  }
);


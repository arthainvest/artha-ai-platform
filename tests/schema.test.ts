import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { assertSeedEnvironmentAllowed } from "@/db/seed";

describe("database schema exports and structure", () => {
  it("exports all 19 Phase B1 domain tables", () => {
    const tables = [
      schema.organizations,
      schema.users,
      schema.organizationMemberships,
      schema.contacts,
      schema.leads,
      schema.leadActivities,
      schema.productCategories,
      schema.financialProducts,
      schema.conversations,
      schema.messages,
      schema.aiAgents,
      schema.aiAgentAssignments,
      schema.knowledgeDocuments,
      schema.knowledgeChunks,
      schema.automationRules,
      schema.automationRuns,
      schema.followUpTasks,
      schema.consentRecords,
      schema.auditLogs,
    ];

    expect(tables).toHaveLength(19);
    const tableNames = tables.map((t) => getTableConfig(t).name);
    expect(new Set(tableNames).size).toBe(19);
  });

  it("defines required domain enum values", () => {
    expect(schema.membershipRoleEnum.enumValues).toEqual([
      "owner",
      "admin",
      "manager",
      "agent",
      "viewer",
    ]);
    expect(schema.leadStatusEnum.enumValues).toEqual([
      "new",
      "contacted",
      "qualified",
      "appointment_scheduled",
      "follow_up",
      "converted",
      "lost",
      "archived",
    ]);
    expect(schema.financialProductTypeEnum.enumValues).toEqual([
      "mutual_funds",
      "insurance",
      "fixed_income",
      "business_investment",
      "other",
    ]);
    expect(schema.channelTypeEnum.enumValues).toEqual([
      "website",
      "whatsapp",
      "instagram",
      "messenger",
      "email",
      "other",
    ]);
    expect(schema.messageSenderTypeEnum.enumValues).toEqual([
      "contact",
      "ai_agent",
      "user",
      "system",
    ]);
    expect(schema.consentTypeEnum.enumValues).toEqual([
      "service_communication",
      "marketing_communication",
      "whatsapp_communication",
      "email_communication",
    ]);
  });

  it("uses exact numeric types (not floating-point) for lead monetary fields", () => {
    const leadsConfig = getTableConfig(schema.leads);
    const budgetMin = leadsConfig.columns.find((c) => c.name === "budget_min");
    const budgetMax = leadsConfig.columns.find((c) => c.name === "budget_max");

    expect(budgetMin?.dataType).toBe("string");
    expect(budgetMin?.columnType).toBe("PgNumeric");
    expect(budgetMax?.dataType).toBe("string");
    expect(budgetMax?.columnType).toBe("PgNumeric");
  });

  it("never stores API keys on ai_agents", () => {
    const agentCols = getTableConfig(schema.aiAgents).columns.map(
      (c) => c.name
    );
    expect(agentCols).not.toContain("api_key");
    expect(agentCols).not.toContain("secret_key");
  });

  it("enforces composite org-scoped foreign keys on child tables", () => {
    const orgScopedTablesWithCompositeFks = [
      schema.leads,
      schema.leadActivities,
      schema.financialProducts,
      schema.conversations,
      schema.messages,
      schema.aiAgentAssignments,
      schema.knowledgeChunks,
      schema.automationRuns,
      schema.followUpTasks,
      schema.consentRecords,
    ];

    for (const table of orgScopedTablesWithCompositeFks) {
      const fks = getTableConfig(table).foreignKeys;
      const hasCompositeOrgFk = fks.some((fk) => {
        const ref = fk.reference();
        return (
          ref.columns.length === 2 &&
          ref.columns.some((col) => col.name === "organization_id")
        );
      });
      expect(hasCompositeOrgFk).toBe(true);
    }
  });

  it("enforces unique constraints for default channel agents and automation idempotency", () => {
    const assignmentIndexes = getTableConfig(schema.aiAgentAssignments).indexes;
    const hasDefaultChannelIdx = assignmentIndexes.some(
      (idx) =>
        idx.config.name === "uq_ai_agent_assignments_org_channel_default" &&
        idx.config.unique === true
    );
    expect(hasDefaultChannelIdx).toBe(true);

    const runIndexes = getTableConfig(schema.automationRuns).indexes;
    const hasIdempotencyIdx = runIndexes.some(
      (idx) =>
        idx.config.name === "uq_automation_runs_org_idempotency" &&
        idx.config.unique === true
    );
    expect(hasIdempotencyIdx).toBe(true);
  });
});

describe("seed environment guard", () => {
  it("refuses to run in production", () => {
    const prev = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    try {
      expect(() => assertSeedEnvironmentAllowed()).toThrow(
        /Refusing to run seed script/
      );
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prev;
    }
  });
});


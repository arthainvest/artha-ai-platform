import { sql } from "drizzle-orm";
import {
  boolean,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { aiAgentStatusEnum, channelTypeEnum } from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const aiAgents = pgTable(
  "ai_agents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    status: aiAgentStatusEnum("status").notNull().default("draft"),
    modelProvider: text("model_provider").notNull(),
    modelName: text("model_name").notNull(),
    systemPrompt: text("system_prompt").notNull(),
    configuration: jsonb("configuration")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_ai_agents_org_id").on(table.organizationId, table.id),
    index("idx_ai_agents_org_status").on(table.organizationId, table.status),
  ]
);

export const aiAgentAssignments = pgTable(
  "ai_agent_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    agentId: uuid("agent_id").notNull(),
    channel: channelTypeEnum("channel").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.agentId],
      foreignColumns: [aiAgents.organizationId, aiAgents.id],
      name: "fk_ai_agent_assignments_org_agent",
    }).onDelete("cascade"),
    uniqueIndex("uq_ai_agent_assignments_org_agent_channel").on(
      table.organizationId,
      table.agentId,
      table.channel
    ),
    uniqueIndex("uq_ai_agent_assignments_org_channel_default")
      .on(table.organizationId, table.channel)
      .where(sql`${table.isDefault} = true`),
  ]
);


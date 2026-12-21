import { and, asc, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { aiAgentAssignments, aiAgents } from "@/db/schema";
import type { ChannelType } from "@/modules/channels/channel.types";
import { AiConfigurationError } from "./ai.errors";
import type { InternalAiAgentConfig, SafeAiAgent } from "./ai.types";

export type AiAgentRecord = typeof aiAgents.$inferSelect;

export function toSafeAiAgent(row: AiAgentRecord): SafeAiAgent {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    description: row.description,
    status: row.status,
    modelProvider: row.modelProvider,
    modelName: row.modelName,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toInternalAiAgentConfig(
  row: AiAgentRecord
): InternalAiAgentConfig {
  if (row.status !== "active") {
    throw new AiConfigurationError(
      `AI agent "${row.name}" is not active (status: ${row.status})`
    );
  }
  if (!row.modelProvider.trim() || !row.modelName.trim()) {
    throw new AiConfigurationError(
      `AI agent "${row.name}" is missing model provider or model name`
    );
  }
  if (!row.systemPrompt.trim()) {
    throw new AiConfigurationError(
      `AI agent "${row.name}" is missing a system prompt`
    );
  }

  return {
    ...toSafeAiAgent(row),
    systemPrompt: row.systemPrompt,
    configuration: row.configuration,
  };
}

export async function listAiAgentsForOrganization(
  db: Database,
  organizationId: string
): Promise<SafeAiAgent[]> {
  const rows = await db
    .select()
    .from(aiAgents)
    .where(eq(aiAgents.organizationId, organizationId))
    .orderBy(asc(aiAgents.createdAt));

  return rows.map(toSafeAiAgent);
}

export async function findAiAgentByIdInOrg(
  db: Database,
  organizationId: string,
  agentId: string
): Promise<AiAgentRecord | null> {
  const rows = await db
    .select()
    .from(aiAgents)
    .where(
      and(eq(aiAgents.organizationId, organizationId), eq(aiAgents.id, agentId))
    )
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Resolves the active AI agent for an organization and channel.
 * Prefers the channel's default assignment; falls back to the organization's
 * earliest active agent if no channel default is assigned.
 */
export async function resolveActiveAiAgentForChannel(
  db: Database,
  organizationId: string,
  channel: ChannelType
): Promise<InternalAiAgentConfig> {
  const assignedRows = await db
    .select({ agent: aiAgents })
    .from(aiAgentAssignments)
    .innerJoin(
      aiAgents,
      and(
        eq(aiAgentAssignments.organizationId, aiAgents.organizationId),
        eq(aiAgentAssignments.agentId, aiAgents.id)
      )
    )
    .where(
      and(
        eq(aiAgentAssignments.organizationId, organizationId),
        eq(aiAgentAssignments.channel, channel),
        eq(aiAgentAssignments.isDefault, true),
        eq(aiAgents.status, "active")
      )
    )
    .limit(1);

  if (assignedRows[0]?.agent) {
    return toInternalAiAgentConfig(assignedRows[0].agent);
  }

  const fallbackRows = await db
    .select()
    .from(aiAgents)
    .where(
      and(
        eq(aiAgents.organizationId, organizationId),
        eq(aiAgents.status, "active")
      )
    )
    .orderBy(asc(aiAgents.createdAt))
    .limit(1);

  if (!fallbackRows[0]) {
    throw new AiConfigurationError(
      `No active AI agent is configured for organization and channel "${channel}"`
    );
  }

  return toInternalAiAgentConfig(fallbackRows[0]);
}


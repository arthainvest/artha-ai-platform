import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { aiAgentAssignments, aiAgents } from "@/db/schema";
import { aiAgentStatusEnum, channelTypeEnum } from "@/db/schema/enums";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";

export const ALLOWED_AI_PROVIDERS = ["anthropic"] as const;
export const ALLOWED_ANTHROPIC_MODELS = [
  "claude-sonnet-4-20250514",
  "claude-3-7-sonnet-20250219",
  "claude-3-5-haiku-20241022",
] as const;

export const createAiAgentSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).nullish(),
    status: z.enum(aiAgentStatusEnum.enumValues).default("draft"),
    modelProvider: z.enum(ALLOWED_AI_PROVIDERS).default("anthropic"),
    modelName: z.enum(ALLOWED_ANTHROPIC_MODELS).default("claude-sonnet-4-20250514"),
    systemPrompt: z.string().trim().min(10).max(4000),
    configuration: z
      .object({
        temperature: z.number().min(0).max(1).default(0.2),
        maxTokens: z.number().int().min(128).max(4096).default(1024),
      })
      .strict()
      .default({ temperature: 0.2, maxTokens: 1024 }),
  })
  .strict();

export const updateAiAgentSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    status: z.enum(aiAgentStatusEnum.enumValues).optional(),
    modelName: z.enum(ALLOWED_ANTHROPIC_MODELS).optional(),
    systemPrompt: z.string().trim().min(10).max(4000).optional(),
    configuration: z
      .object({
        temperature: z.number().min(0).max(1).optional(),
        maxTokens: z.number().int().min(128).max(4096).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, "At least one field is required");

export const assignAiAgentChannelSchema = z
  .object({
    channel: z.enum(channelTypeEnum.enumValues),
    isDefault: z.boolean().default(true),
  })
  .strict();

export async function createOrganizationAiAgent(
  ctx: AuthorizedRequestContext,
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = createAiAgentSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const now = new Date();
  const [agent] = await db
    .insert(aiAgents)
    .values({
      organizationId: ctx.organization.id,
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      status: parsed.data.status,
      modelProvider: parsed.data.modelProvider,
      modelName: parsed.data.modelName,
      systemPrompt: parsed.data.systemPrompt,
      configuration: parsed.data.configuration,
      createdBy: ctx.user.id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return agent!;
}

export async function updateOrganizationAiAgent(
  ctx: AuthorizedRequestContext,
  agentId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const idParsed = z.string().uuid().safeParse(agentId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid AI agent ID");
  }
  const parsed = updateAiAgentSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const existingRows = await db
    .select()
    .from(aiAgents)
    .where(
      and(
        eq(aiAgents.organizationId, ctx.organization.id),
        eq(aiAgents.id, idParsed.data)
      )
    )
    .limit(1);
  const existing = existingRows[0];
  if (!existing) {
    throw new NotFoundError("AI agent not found");
  }

  const mergedConfig = parsed.data.configuration
    ? { ...existing.configuration, ...parsed.data.configuration }
    : undefined;

  const [updated] = await db
    .update(aiAgents)
    .set({
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.description !== undefined
        ? { description: parsed.data.description }
        : {}),
      ...(parsed.data.status !== undefined
        ? { status: parsed.data.status }
        : {}),
      ...(parsed.data.modelName !== undefined
        ? { modelName: parsed.data.modelName }
        : {}),
      ...(parsed.data.systemPrompt !== undefined
        ? { systemPrompt: parsed.data.systemPrompt }
        : {}),
      ...(mergedConfig ? { configuration: mergedConfig } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(aiAgents.organizationId, ctx.organization.id),
        eq(aiAgents.id, existing.id)
      )
    )
    .returning();

  return updated!;
}

export async function assignAiAgentToChannel(
  ctx: AuthorizedRequestContext,
  agentId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const idParsed = z.string().uuid().safeParse(agentId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid AI agent ID");
  }
  const parsed = assignAiAgentChannelSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return db.transaction(async (tx) => {
    const agentRows = await tx
      .select()
      .from(aiAgents)
      .where(
        and(
          eq(aiAgents.organizationId, ctx.organization.id),
          eq(aiAgents.id, idParsed.data)
        )
      )
      .limit(1);
    if (!agentRows[0]) {
      throw new NotFoundError("AI agent not found");
    }

    if (parsed.data.isDefault) {
      await tx
        .update(aiAgentAssignments)
        .set({ isDefault: false })
        .where(
          and(
            eq(aiAgentAssignments.organizationId, ctx.organization.id),
            eq(aiAgentAssignments.channel, parsed.data.channel),
            eq(aiAgentAssignments.isDefault, true)
          )
        );
    }

    const [assignment] = await tx
      .insert(aiAgentAssignments)
      .values({
        organizationId: ctx.organization.id,
        agentId: agentRows[0].id,
        channel: parsed.data.channel,
        isDefault: parsed.data.isDefault,
        createdAt: new Date(),
      })
      .returning();

    return assignment!;
  });
}


import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { contacts, conversations, messages } from "@/db/schema";
import { widgetConfigs, widgetSessions } from "@/db/schema/security";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { appendCustomerMessageInternal } from "@/modules/messages/message.service";
import { findOrganizationById } from "@/modules/organizations/organization.repository";
import {
  createWidgetSessionSchema,
  sendWidgetMessageSchema,
  updateWidgetConfigSchema,
} from "./widget.schemas";

export type WidgetConfigRecord = typeof widgetConfigs.$inferSelect;
export type WidgetSessionRecord = typeof widgetSessions.$inferSelect;

export function hashWidgetToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function isWidgetOriginAllowed(
  allowedOrigins: readonly string[],
  requestOrigin: string | null
): boolean {
  if (allowedOrigins.length === 0) {
    return true;
  }
  if (!requestOrigin) {
    return false;
  }
  return allowedOrigins.includes(requestOrigin);
}

export async function getWidgetConfigForAdmin(
  ctx: AuthorizedRequestContext,
  db: Database = getDb()
): Promise<WidgetConfigRecord> {
  const existing = await db
    .select()
    .from(widgetConfigs)
    .where(eq(widgetConfigs.organizationId, ctx.organization.id))
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  const publicId = `wgt_${randomBytes(12).toString("hex")}`;
  const now = new Date();
  const inserted = await db
    .insert(widgetConfigs)
    .values({
      organizationId: ctx.organization.id,
      publicId,
      enabled: false,
      allowedOrigins: [],
      welcomeMessage: null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: [widgetConfigs.organizationId] })
    .returning();

  if (inserted[0]) {
    return inserted[0];
  }

  const refetched = await db
    .select()
    .from(widgetConfigs)
    .where(eq(widgetConfigs.organizationId, ctx.organization.id))
    .limit(1);
  return refetched[0]!;
}

export async function updateWidgetConfigForAdmin(
  ctx: AuthorizedRequestContext,
  rawBody: unknown,
  db: Database = getDb()
): Promise<WidgetConfigRecord> {
  const parsed = updateWidgetConfigSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const current = await getWidgetConfigForAdmin(ctx, db);
  const now = new Date();
  const updated = await db
    .update(widgetConfigs)
    .set({
      ...(parsed.data.enabled !== undefined
        ? { enabled: parsed.data.enabled }
        : {}),
      ...(parsed.data.allowedOrigins !== undefined
        ? { allowedOrigins: parsed.data.allowedOrigins }
        : {}),
      ...(parsed.data.welcomeMessage !== undefined
        ? { welcomeMessage: parsed.data.welcomeMessage }
        : {}),
      updatedAt: now,
    })
    .where(eq(widgetConfigs.id, current.id))
    .returning();

  return updated[0]!;
}

export async function createAnonymousWidgetSession(
  publicId: string,
  requestOrigin: string | null,
  rawBody: unknown,
  db: Database = getDb()
): Promise<{
  sessionId: string;
  token: string;
  expiresAt: Date;
  welcomeMessage: string | null;
  allowedOrigins: string[];
}> {
  const configRows = await db
    .select()
    .from(widgetConfigs)
    .where(eq(widgetConfigs.publicId, publicId))
    .limit(1);
  const config = configRows[0];
  if (!config || !config.enabled) {
    throw new NotFoundError("Widget is not available");
  }

  const org = await findOrganizationById(db, config.organizationId);
  if (!org || org.status !== "active") {
    throw new NotFoundError("Widget is not available");
  }

  if (!isWidgetOriginAllowed(config.allowedOrigins, requestOrigin)) {
    throw new ForbiddenError("Origin is not allowed for this widget");
  }

  const parsed = createWidgetSessionSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const env = getEnv();
  const rawToken = `wgs_${randomBytes(32).toString("hex")}`;
  const tokenHash = hashWidgetToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + env.WIDGET_SESSION_TTL_MINUTES * 60 * 1000
  );

  const session = await db.transaction(async (tx) => {
    const [contact] = await tx
      .insert(contacts)
      .values({
        organizationId: config.organizationId,
        firstName: parsed.data.firstName,
        email: parsed.data.email?.toLowerCase() ?? null,
        phone: parsed.data.phone ?? null,
        source: "website",
        lifecycleStatus: "prospect",
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: contacts.id });

    const [conversation] = await tx
      .insert(conversations)
      .values({
        organizationId: config.organizationId,
        contactId: contact!.id,
        channel: "website",
        status: "open",
        aiEnabled: true,
        startedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: conversations.id });

    const [createdSession] = await tx
      .insert(widgetSessions)
      .values({
        organizationId: config.organizationId,
        widgetConfigId: config.id,
        contactId: contact!.id,
        conversationId: conversation!.id,
        tokenHash,
        origin: requestOrigin,
        expiresAt,
        lastActiveAt: now,
        createdAt: now,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: config.organizationId,
      actorUserId: null,
      action: "conversation_created",
      resourceType: "conversation",
      resourceId: conversation!.id,
      metadata: { channel: "website", widgetSessionId: createdSession!.id },
    });

    return createdSession!;
  });

  return {
    sessionId: session.id,
    token: rawToken,
    expiresAt: session.expiresAt,
    welcomeMessage: config.welcomeMessage,
    allowedOrigins: config.allowedOrigins,
  };
}

export async function authenticateWidgetSession(
  publicId: string,
  bearerToken: string | null,
  requestOrigin: string | null,
  db: Database = getDb()
): Promise<{ config: WidgetConfigRecord; session: WidgetSessionRecord }> {
  if (!bearerToken || !bearerToken.startsWith("wgs_")) {
    throw new UnauthenticatedError("Valid widget session token is required");
  }

  const tokenHash = hashWidgetToken(bearerToken);
  const rows = await db
    .select()
    .from(widgetSessions)
    .where(eq(widgetSessions.tokenHash, tokenHash))
    .limit(1);
  const session = rows[0];
  if (!session || session.revokedAt) {
    throw new UnauthenticatedError("Widget session is invalid or revoked");
  }

  const now = new Date();
  if (session.expiresAt.getTime() <= now.getTime()) {
    throw new UnauthenticatedError("Widget session has expired");
  }

  const configRows = await db
    .select()
    .from(widgetConfigs)
    .where(
      and(
        eq(widgetConfigs.id, session.widgetConfigId),
        eq(widgetConfigs.publicId, publicId),
        eq(widgetConfigs.enabled, true)
      )
    )
    .limit(1);
  const config = configRows[0];
  if (!config) {
    throw new NotFoundError("Widget is not available");
  }

  if (!isWidgetOriginAllowed(config.allowedOrigins, requestOrigin)) {
    throw new ForbiddenError("Origin is not allowed for this widget");
  }

  return { config, session };
}

export async function sendWidgetCustomerMessage(
  publicId: string,
  bearerToken: string | null,
  requestOrigin: string | null,
  rawBody: unknown,
  db: Database = getDb()
): Promise<{
  id: string;
  senderType: string;
  content: string;
  createdAt: Date;
}> {
  const { session } = await authenticateWidgetSession(
    publicId,
    bearerToken,
    requestOrigin,
    db
  );

  const parsed = sendWidgetMessageSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const { message } = await appendCustomerMessageInternal(
    {
      organizationId: session.organizationId,
      conversationId: session.conversationId,
      contactId: session.contactId,
      content: parsed.data.content,
      contentType: "text",
      externalMessageId: parsed.data.externalMessageId ?? null,
    },
    db
  );

  await db
    .update(widgetSessions)
    .set({ lastActiveAt: new Date() })
    .where(eq(widgetSessions.id, session.id));

  return {
    id: message.id,
    senderType: message.senderType,
    content: message.content,
    createdAt: message.createdAt,
  };
}

export async function listWidgetSessionMessages(
  publicId: string,
  bearerToken: string | null,
  requestOrigin: string | null,
  db: Database = getDb()
): Promise<
  Array<{
    id: string;
    senderType: string;
    content: string;
    createdAt: Date;
  }>
> {
  const { session } = await authenticateWidgetSession(
    publicId,
    bearerToken,
    requestOrigin,
    db
  );

  return db
    .select({
      id: messages.id,
      senderType: messages.senderType,
      content: messages.content,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(
      and(
        eq(messages.organizationId, session.organizationId),
        eq(messages.conversationId, session.conversationId),
        inArray(messages.senderType, ["contact", "ai_agent", "user"])
      )
    )
    .orderBy(asc(messages.createdAt), asc(messages.id))
    .limit(100);
}

export async function revokeWidgetSession(
  ctx: AuthorizedRequestContext,
  sessionId: string,
  db: Database = getDb()
): Promise<void> {
  await db
    .update(widgetSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(widgetSessions.organizationId, ctx.organization.id),
        eq(widgetSessions.id, sessionId),
        isNull(widgetSessions.revokedAt)
      )
    );
}


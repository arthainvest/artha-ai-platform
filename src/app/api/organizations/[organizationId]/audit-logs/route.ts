import { and, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema/audit";
import {
  buildPaginationMeta,
  paginationQuerySchema,
  searchParamsToObject,
} from "@/lib/pagination";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface AuditLogsRouteContext {
  params: Promise<{ organizationId: string }>;
}

const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().min(1).max(80).optional(),
  resourceType: z.string().trim().min(1).max(80).optional(),
  resourceId: z.string().trim().min(1).max(128).optional(),
  actorUserId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export async function GET(
  request: Request,
  context: AuditLogsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "audit_logs:read"
    );

    const url = new URL(request.url);
    const parsed = listAuditLogsQuerySchema.safeParse(
      searchParamsToObject(url.searchParams)
    );
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues.map((i) => i.message).join("; ")
      );
    }

    const filters = parsed.data;
    const conditions: SQL[] = [
      eq(auditLogs.organizationId, authCtx.organization.id),
    ];
    if (filters.action) {
      conditions.push(eq(auditLogs.action, filters.action));
    }
    if (filters.resourceType) {
      conditions.push(eq(auditLogs.resourceType, filters.resourceType));
    }
    if (filters.resourceId) {
      conditions.push(eq(auditLogs.resourceId, filters.resourceId));
    }
    if (filters.actorUserId) {
      conditions.push(eq(auditLogs.actorUserId, filters.actorUserId));
    }
    if (filters.from) {
      conditions.push(gte(auditLogs.createdAt, filters.from));
    }
    if (filters.to) {
      conditions.push(lte(auditLogs.createdAt, filters.to));
    }

    const whereClause = and(...conditions);
    const offset = (filters.page - 1) * filters.limit;
    const db = getDb();

    const [items, countRows] = await Promise.all([
      db
        .select({
          id: auditLogs.id,
          organizationId: auditLogs.organizationId,
          actorUserId: auditLogs.actorUserId,
          action: auditLogs.action,
          resourceType: auditLogs.resourceType,
          resourceId: auditLogs.resourceId,
          metadata: auditLogs.metadata,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(filters.limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(auditLogs)
        .where(whereClause),
    ]);

    return NextResponse.json(
      {
        data: items,
        pagination: buildPaginationMeta(
          filters.page,
          filters.limit,
          countRows[0]?.count ?? 0
        ),
      },
      { status: 200 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}


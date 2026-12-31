import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { monthlyGrowthReports } from "@/db/schema/analytics";
import { getProfessionalGrowthDashboard } from "@/modules/analytics/analytics.service";
import {
  exportReportQuerySchema,
  generateMonthlyReportSchema,
  reportIdParamSchema,
} from "@/modules/analytics/analytics.schemas";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import { assertFeatureEntitled } from "@/modules/platform-admin/entitlements.service";

export type MonthlyGrowthReportRecord =
  typeof monthlyGrowthReports.$inferSelect;

/**
 * Prevents CSV formula injection (Excel/Sheets =, +, -, @, tab, CR prefixes).
 */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

function getMonthDateBounds(reportMonth: string): {
  fromDate: string;
  toDate: string;
} {
  const [yStr, mStr] = reportMonth.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    fromDate: `${reportMonth}-01`,
    toDate: `${reportMonth}-${String(lastDay).padStart(2, "0")}`,
  };
}

export async function generateMonthlyGrowthReport(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = generateMonthlyReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);
  await assertFeatureEntitled(ctx.organization.id, "monthly_reports", db);

  const { fromDate, toDate } = getMonthDateBounds(parsed.data.reportMonth);
  const dashboard = await getProfessionalGrowthDashboard(
    ctx,
    profId,
    {
      preset: "custom",
      fromDate,
      toDate,
      timezone: parsed.data.reportingTimezone,
      comparePrevious: "true",
    },
    db
  );

  const reportPayload = {
    reportMonth: parsed.data.reportMonth,
    reportingTimezone: parsed.data.reportingTimezone,
    professional: {
      id: prof.id,
      displayName: prof.displayName,
      vertical: prof.vertical,
    },
    overview: dashboard.overview,
    conversionRates: dashboard.conversionRates,
    comparison: dashboard.comparison,
    attributionBreakdown: dashboard.attributionBreakdown,
    unavailableMetrics: dashboard.unavailableMetrics,
    measurementLimitations: dashboard.measurementLimitations,
  };

  const contentHash = createHash("sha256")
    .update(JSON.stringify(reportPayload))
    .digest("hex");

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const latest = await tx
      .select({ versionNumber: monthlyGrowthReports.versionNumber })
      .from(monthlyGrowthReports)
      .where(
        and(
          eq(monthlyGrowthReports.organizationId, ctx.organization.id),
          eq(monthlyGrowthReports.professionalId, profId),
          eq(monthlyGrowthReports.reportMonth, parsed.data.reportMonth)
        )
      )
      .orderBy(desc(monthlyGrowthReports.versionNumber))
      .limit(1);

    const nextVersion = (latest[0]?.versionNumber ?? 0) + 1;
    const now = new Date();

    const [report] = await tx
      .insert(monthlyGrowthReports)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        reportMonth: parsed.data.reportMonth,
        reportingTimezone: parsed.data.reportingTimezone,
        versionNumber: nextVersion,
        status: "completed",
        metricDefinitionVersion: "v1",
        dataFreshnessAt: now,
        reportPayload,
        contentHash,
        generatedBy: ctx.user.id,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "growth_report_generated",
      resourceType: "monthly_growth_report",
      resourceId: report!.id,
      metadata: {
        professionalId: profId,
        reportMonth: report!.reportMonth,
        versionNumber: report!.versionNumber,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "growth_report.generated",
      aggregateType: "monthly_growth_report",
      aggregateId: report!.id,
      actorUserId: ctx.user.id,
      payload: {
        reportId: report!.id,
        professionalId: profId,
        reportMonth: report!.reportMonth,
        versionNumber: report!.versionNumber,
      },
    });

    return report!;
  });
}

export async function listMonthlyReports(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  return withTenantContext(db, ctx.organization.id, (tx) =>
    tx
      .select()
      .from(monthlyGrowthReports)
      .where(
        and(
          eq(monthlyGrowthReports.organizationId, ctx.organization.id),
          eq(monthlyGrowthReports.professionalId, profId)
        )
      )
      .orderBy(
        desc(monthlyGrowthReports.reportMonth),
        desc(monthlyGrowthReports.versionNumber)
      )
  );
}

export async function exportMonthlyReport(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawReportId: string,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const reportId = reportIdParamSchema.parse(rawReportId);
  const parsed = exportReportQuerySchema.safeParse(rawQuery ?? {});
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const [report] = await withTenantContext(db, ctx.organization.id, (tx) =>
    tx
      .select()
      .from(monthlyGrowthReports)
      .where(
        and(
          eq(monthlyGrowthReports.organizationId, ctx.organization.id),
          eq(monthlyGrowthReports.professionalId, profId),
          eq(monthlyGrowthReports.id, reportId)
        )
      )
      .limit(1)
  );

  if (!report) {
    throw new NotFoundError("Monthly growth report not found");
  }

  const payload = report.reportPayload as Record<string, unknown>;
  const overview = (payload.overview ?? {}) as Record<string, unknown>;

  if (parsed.data.format === "json") {
    return {
      format: "json" as const,
      content: JSON.stringify(report, null, 2),
    };
  }

  if (parsed.data.format === "csv") {
    const lines = [
      [escapeCsvCell("metric"), escapeCsvCell("value")].join(","),
      ...Object.entries(overview).map(([k, v]) =>
        [escapeCsvCell(k), escapeCsvCell(String(v ?? 0))].join(",")
      ),
    ];
    return {
      format: "csv" as const,
      content: lines.join("\n"),
    };
  }

  const mdLines = [
    `# Monthly Growth Report — ${report.reportMonth} (v${report.versionNumber})`,
    "",
    `Timezone: ${report.reportingTimezone}`,
    `Generated At: ${report.createdAt.toISOString()}`,
    "",
    "## Metrics Overview",
    ...Object.entries(overview).map(([k, v]) => `- **${k}**: ${String(v ?? 0)}`),
  ];
  return {
    format: "markdown" as const,
    content: mdLines.join("\n"),
  };
}


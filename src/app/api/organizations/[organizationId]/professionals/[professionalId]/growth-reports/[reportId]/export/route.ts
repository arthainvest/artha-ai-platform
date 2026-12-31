import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { exportMonthlyReport } from "@/modules/growth-reports/report.service";

interface ReportExportContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    reportId: string;
  }>;
}

export async function GET(
  request: Request,
  context: ReportExportContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, reportId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "growth_reports:export"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["growth_reports_export", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await exportMonthlyReport(
      authCtx,
      professionalId,
      reportId,
      { format: url.searchParams.get("format") ?? "json" }
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


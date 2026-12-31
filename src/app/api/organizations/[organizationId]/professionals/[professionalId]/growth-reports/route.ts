import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  generateMonthlyGrowthReport,
  listMonthlyReports,
} from "@/modules/growth-reports/report.service";

interface GrowthReportsContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: GrowthReportsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "growth_reports:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["growth_reports_list", authCtx.organization.id, authCtx.user.id],
    });
    const reports = await listMonthlyReports(authCtx, professionalId);
    return NextResponse.json({ reports }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: GrowthReportsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "growth_reports:generate"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["growth_reports_gen", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const report = await generateMonthlyGrowthReport(
      authCtx,
      professionalId,
      body
    );
    return NextResponse.json({ report }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


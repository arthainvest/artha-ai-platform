import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProfessionalGrowthDashboard } from "@/modules/analytics/analytics.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface ProfAnalyticsContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: ProfAnalyticsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "analytics:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["prof_analytics", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const dashboard = await getProfessionalGrowthDashboard(
      authCtx,
      professionalId,
      {
        preset: url.searchParams.get("preset") ?? undefined,
        fromDate: url.searchParams.get("fromDate") ?? undefined,
        toDate: url.searchParams.get("toDate") ?? undefined,
        timezone: url.searchParams.get("timezone") ?? undefined,
        comparePrevious: url.searchParams.get("comparePrevious") ?? undefined,
      }
    );
    return NextResponse.json(dashboard, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


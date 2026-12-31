import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getOrganizationGrowthSummary } from "@/modules/analytics/analytics.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface OrgAnalyticsContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  request: Request,
  context: OrgAnalyticsContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "analytics:read_organization"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["org_analytics", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const summary = await getOrganizationGrowthSummary(authCtx, {
      preset: url.searchParams.get("preset") ?? undefined,
      fromDate: url.searchParams.get("fromDate") ?? undefined,
      toDate: url.searchParams.get("toDate") ?? undefined,
      timezone: url.searchParams.get("timezone") ?? undefined,
    });
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


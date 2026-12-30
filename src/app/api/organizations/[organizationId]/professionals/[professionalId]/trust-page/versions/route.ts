import { NextResponse } from "next/server";
import { searchParamsToObject } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listTrustPageVersions } from "@/modules/trust-pages/trust-page.service";

interface TrustPageContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: TrustPageContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "trust_pages:read_history"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["trust_page_versions", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await listTrustPageVersions(
      authCtx,
      professionalId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listReviewQueue } from "@/modules/compliance/review.service";

interface ReviewQueueContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  request: Request,
  context: ReviewQueueContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "compliance_reviews_list",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const url = new URL(request.url);
    const result = await listReviewQueue(authCtx, {
      status: url.searchParams.get("status") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


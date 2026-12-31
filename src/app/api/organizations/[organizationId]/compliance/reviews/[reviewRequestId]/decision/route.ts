import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { decideContentReview } from "@/modules/compliance/review.service";

interface ReviewDecisionContext {
  params: Promise<{ organizationId: string; reviewRequestId: string }>;
}

export async function POST(
  request: Request,
  context: ReviewDecisionContext
): Promise<NextResponse> {
  try {
    const { organizationId, reviewRequestId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:approve"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_review_decide",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const body = await parseJsonBody(request);
    const result = await decideContentReview(authCtx, reviewRequestId, body);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


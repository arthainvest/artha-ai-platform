import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { assignReviewer } from "@/modules/compliance/review.service";

interface AssignReviewerContext {
  params: Promise<{ organizationId: string; reviewRequestId: string }>;
}

export async function POST(
  request: Request,
  context: AssignReviewerContext
): Promise<NextResponse> {
  try {
    const { organizationId, reviewRequestId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:review"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_review_assign",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const body = await parseJsonBody(request);
    const reviewRequest = await assignReviewer(authCtx, reviewRequestId, body);
    return NextResponse.json({ reviewRequest }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


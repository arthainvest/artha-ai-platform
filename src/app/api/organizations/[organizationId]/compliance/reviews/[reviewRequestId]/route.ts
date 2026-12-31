import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getReviewRequestDetails,
  withdrawReviewRequest,
} from "@/modules/compliance/review.service";

interface ReviewItemContext {
  params: Promise<{ organizationId: string; reviewRequestId: string }>;
}

export async function GET(
  _request: Request,
  context: ReviewItemContext
): Promise<NextResponse> {
  try {
    const { organizationId, reviewRequestId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "compliance_review_get",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const result = await getReviewRequestDetails(authCtx, reviewRequestId);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  _request: Request,
  context: ReviewItemContext
): Promise<NextResponse> {
  try {
    const { organizationId, reviewRequestId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:submit_review"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_review_withdraw",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const reviewRequest = await withdrawReviewRequest(
      authCtx,
      reviewRequestId
    );
    return NextResponse.json({ reviewRequest }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


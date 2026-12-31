import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { submitContentForReview } from "@/modules/compliance/review.service";

interface ReviewSubmitContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    contentId: string;
    versionId: string;
  }>;
}

export async function POST(
  request: Request,
  context: ReviewSubmitContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId, versionId } =
      await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:submit_review"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_submit_review",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const body = await parseJsonBody(request);
    const reviewRequest = await submitContentForReview(
      authCtx,
      professionalId,
      contentId,
      versionId,
      body
    );
    return NextResponse.json({ reviewRequest }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


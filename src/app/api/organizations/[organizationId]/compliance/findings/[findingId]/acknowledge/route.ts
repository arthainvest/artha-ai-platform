import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { acknowledgeAmberFinding } from "@/modules/compliance/review.service";

interface AcknowledgeContext {
  params: Promise<{ organizationId: string; findingId: string }>;
}

export async function POST(
  request: Request,
  context: AcknowledgeContext
): Promise<NextResponse> {
  try {
    const { organizationId, findingId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:acknowledge_warning"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_ack_finding",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const body = await parseJsonBody(request);
    const finding = await acknowledgeAmberFinding(authCtx, findingId, body);
    return NextResponse.json({ finding }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


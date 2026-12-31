import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { revokePublicationAuthorization } from "@/modules/compliance/publication.service";

interface RevokeAuthContext {
  params: Promise<{ organizationId: string; authorizationId: string }>;
}

export async function POST(
  request: Request,
  context: RevokeAuthContext
): Promise<NextResponse> {
  try {
    const { organizationId, authorizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:revoke_approval"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_revoke_pub",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const body = await parseJsonBody(request);
    const authorization = await revokePublicationAuthorization(
      authCtx,
      authorizationId,
      body
    );
    return NextResponse.json({ authorization }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


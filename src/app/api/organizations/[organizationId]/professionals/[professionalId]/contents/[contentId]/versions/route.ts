import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listContentVersions } from "@/modules/content/content.service";

interface ContentVersionsContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    contentId: string;
  }>;
}

export async function GET(
  _request: Request,
  context: ContentVersionsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content:read_history"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "content_versions",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const versions = await listContentVersions(
      authCtx,
      professionalId,
      contentId
    );
    return NextResponse.json({ versions }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


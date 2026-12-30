import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getContentProject,
  updateContentProjectDraft,
} from "@/modules/content/content.service";

interface ContentItemContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    contentId: string;
  }>;
}

export async function GET(
  _request: Request,
  context: ContentItemContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["content_get", authCtx.organization.id, authCtx.user.id],
    });
    const result = await getContentProject(authCtx, professionalId, contentId);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: ContentItemContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content:update"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["content_update", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const result = await updateContentProjectDraft(
      authCtx,
      professionalId,
      contentId,
      body
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { exportContentDraft } from "@/modules/content/content.service";

interface ContentExportContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    contentId: string;
  }>;
}

export async function GET(
  request: Request,
  context: ContentExportContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content:export"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "content_export",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const url = new URL(request.url);
    const result = await exportContentDraft(authCtx, professionalId, contentId, {
      format: url.searchParams.get("format") ?? "markdown",
      versionNumber: url.searchParams.get("versionNumber") ?? undefined,
      exportMode: url.searchParams.get("exportMode") ?? "internal_draft",
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


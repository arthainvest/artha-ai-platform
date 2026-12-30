import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  NotFoundError,
  toErrorResponse,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  archiveContentProject,
  duplicateContentProject,
  generateContentWithBrandTwin,
} from "@/modules/content/content.service";

interface ContentActionContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    contentId: string;
    action: string;
  }>;
}

async function parseOptionalJsonBody(request: Request): Promise<unknown> {
  const cl = request.headers.get("content-length");
  if (cl === "0") {
    return {};
  }
  try {
    return await parseJsonBody(request);
  } catch {
    return {};
  }
}

export async function POST(
  request: Request,
  context: ContentActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId, action } =
      await context.params;

    if (action === "generate") {
      const authCtx = await authorizeOrganizationRequest(
        organizationId,
        "content:generate"
      );
      await enforceRateLimit({
        category: "ai_process",
        identityParts: [
          "content_generate",
          authCtx.organization.id,
          authCtx.user.id,
        ],
      });
      const body = await parseOptionalJsonBody(request);
      const result = await generateContentWithBrandTwin(
        authCtx,
        professionalId,
        contentId,
        body
      );
      return NextResponse.json(result, { status: 200 });
    }

    if (action === "regenerate") {
      const authCtx = await authorizeOrganizationRequest(
        organizationId,
        "content:regenerate"
      );
      await enforceRateLimit({
        category: "ai_process",
        identityParts: [
          "content_regenerate",
          authCtx.organization.id,
          authCtx.user.id,
        ],
      });
      const body = await parseOptionalJsonBody(request);
      const result = await generateContentWithBrandTwin(
        authCtx,
        professionalId,
        contentId,
        body,
        {},
        { isRegeneration: true }
      );
      return NextResponse.json(result, { status: 200 });
    }

    if (action === "duplicate") {
      const authCtx = await authorizeOrganizationRequest(
        organizationId,
        "content:create"
      );
      await enforceRateLimit({
        category: "mutation",
        identityParts: [
          "content_duplicate",
          authCtx.organization.id,
          authCtx.user.id,
        ],
      });
      const result = await duplicateContentProject(
        authCtx,
        professionalId,
        contentId
      );
      return NextResponse.json(result, { status: 201 });
    }

    if (action === "archive") {
      const authCtx = await authorizeOrganizationRequest(
        organizationId,
        "content:archive"
      );
      await enforceRateLimit({
        category: "mutation",
        identityParts: [
          "content_archive",
          authCtx.organization.id,
          authCtx.user.id,
        ],
      });
      const project = await archiveContentProject(
        authCtx,
        professionalId,
        contentId
      );
      return NextResponse.json({ project }, { status: 200 });
    }

    throw new NotFoundError(`Unknown content action: ${action}`);
  } catch (error) {
    return toErrorResponse(error);
  }
}

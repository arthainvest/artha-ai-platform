import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  createContentProject,
  listContentProjects,
} from "@/modules/content/content.service";

interface ContentsContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: ContentsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["content_list", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await listContentProjects(authCtx, professionalId, {
      status: url.searchParams.get("status") ?? undefined,
      contentType: url.searchParams.get("contentType") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: ContentsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content:create"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["content_create", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const result = await createContentProject(authCtx, professionalId, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


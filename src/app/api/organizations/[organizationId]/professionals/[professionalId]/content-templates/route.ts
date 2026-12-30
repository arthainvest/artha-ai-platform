import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { createContentTemplateSchema } from "@/modules/content/content.schemas";
import {
  createOrganizationContentTemplate,
  listContentTemplates,
} from "@/modules/content-templates/template.registry";

interface ContentTemplatesContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: ContentTemplatesContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content_templates:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "content_templates_list",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const url = new URL(request.url);
    const result = await listContentTemplates(authCtx, {
      vertical: url.searchParams.get("vertical") ?? undefined,
      contentType: url.searchParams.get("contentType") ?? undefined,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: ContentTemplatesContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content_templates:manage"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "content_templates_create",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const body = await parseJsonBody(request);
    const parsed = createContentTemplateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues.map((i) => i.message).join("; ")
      );
    }
    const template = await createOrganizationContentTemplate(
      authCtx,
      parsed.data
    );
    return NextResponse.json({ template }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  instantiateAutomationTemplateForOrg,
  listPlatformAutomationTemplates,
} from "@/modules/platform-admin/automation-templates.service";

interface OrgAutoTemplatesContext {
  params: Promise<{ organizationId: string }>;
}

const instantiateSchema = z.object({
  templateKey: z.string().trim().min(3).max(100),
});

export async function GET(
  _request: Request,
  context: OrgAutoTemplatesContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["org_auto_tpl_list", authCtx.organization.id, authCtx.user.id],
    });
    return NextResponse.json(
      { templates: listPlatformAutomationTemplates() },
      { status: 200 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: OrgAutoTemplatesContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:manage"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["org_auto_tpl_inst", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const parsed = instantiateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
    }
    const rule = await instantiateAutomationTemplateForOrg(
      authCtx,
      parsed.data.templateKey
    );
    return NextResponse.json({ rule }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


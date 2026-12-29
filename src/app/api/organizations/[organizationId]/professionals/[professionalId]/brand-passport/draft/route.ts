import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  createNewDraftFromVersion,
  updateBrandDraft,
} from "@/modules/brand-passport/brand-passport.service";

interface BrandDraftContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function POST(
  request: Request,
  context: BrandDraftContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_passport:create"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["brand_draft_create", authCtx.organization.id, authCtx.user.id],
    });
    let body: unknown = {};
    try {
      body = await parseJsonBody(request);
    } catch {
      body = {};
    }
    const version = await createNewDraftFromVersion(
      authCtx,
      professionalId,
      body
    );
    return NextResponse.json({ version }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: BrandDraftContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_passport:update"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["brand_draft_patch", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const version = await updateBrandDraft(authCtx, professionalId, body);
    return NextResponse.json({ version }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


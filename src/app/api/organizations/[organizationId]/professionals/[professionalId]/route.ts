import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getProfessionalById,
  updateProfessional,
} from "@/modules/professionals/professional.service";

interface ProfessionalRouteContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: ProfessionalRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "professionals:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["professional_get", authCtx.organization.id, authCtx.user.id],
    });
    const professional = await getProfessionalById(authCtx, professionalId);
    return NextResponse.json({ professional }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: ProfessionalRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "professionals:update"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["professional_patch", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const professional = await updateProfessional(
      authCtx,
      professionalId,
      body
    );
    return NextResponse.json({ professional }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


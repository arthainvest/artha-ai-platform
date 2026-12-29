import { NextResponse } from "next/server";
import { parseJsonBody, searchParamsToObject } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  createProfessional,
  listProfessionals,
} from "@/modules/professionals/professional.service";

interface ProfessionalsRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  request: Request,
  context: ProfessionalsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "professionals:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["professionals_list", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await listProfessionals(
      authCtx,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: ProfessionalsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "professionals:create"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["professionals_create", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const professional = await createProfessional(authCtx, body);
    return NextResponse.json({ professional }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


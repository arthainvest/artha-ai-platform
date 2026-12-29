import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { suspendProfessional } from "@/modules/professionals/professional.service";

interface ProfessionalActionContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function POST(
  request: Request,
  context: ProfessionalActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "professionals:archive"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["professional_suspend", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const professional = await suspendProfessional(
      authCtx,
      professionalId,
      body
    );
    return NextResponse.json({ professional }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


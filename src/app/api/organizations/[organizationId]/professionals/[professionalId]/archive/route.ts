import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { archiveProfessional } from "@/modules/professionals/professional.service";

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
      identityParts: ["professional_archive", authCtx.organization.id, authCtx.user.id],
    });
    let body: unknown = {};
    try {
      body = await parseJsonBody(request);
    } catch {
      body = {};
    }
    const professional = await archiveProfessional(
      authCtx,
      professionalId,
      body
    );
    return NextResponse.json({ professional }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


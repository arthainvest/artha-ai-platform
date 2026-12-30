import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  createTrustPage,
  getTrustPage,
} from "@/modules/trust-pages/trust-page.service";

interface TrustPageContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: TrustPageContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "trust_pages:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["trust_page_get", authCtx.organization.id, authCtx.user.id],
    });
    const trustPage = await getTrustPage(authCtx, professionalId);
    return NextResponse.json({ trustPage }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: TrustPageContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "trust_pages:create"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["trust_page_create", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const trustPage = await createTrustPage(authCtx, professionalId, body);
    return NextResponse.json({ trustPage }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { withdrawContactConsent } from "@/modules/consent/consent.service";

interface WithdrawConsentRouteContext {
  params: Promise<{ organizationId: string; contactId: string }>;
}

export async function POST(
  request: Request,
  context: WithdrawConsentRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, contactId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "consent:manage"
    );
    const body = await parseJsonBody(request);
    const consent = await withdrawContactConsent(authCtx, contactId, body);
    return NextResponse.json({ consent }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody, searchParamsToObject } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  listContactConsents,
  recordContactConsent,
} from "@/modules/consent/consent.service";

interface ContactConsentsRouteContext {
  params: Promise<{ organizationId: string; contactId: string }>;
}

export async function GET(
  request: Request,
  context: ContactConsentsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, contactId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "consent:read"
    );
    const url = new URL(request.url);
    const result = await listContactConsents(
      authCtx,
      contactId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: ContactConsentsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, contactId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "consent:manage"
    );
    const body = await parseJsonBody(request);
    const consent = await recordContactConsent(authCtx, contactId, body);
    return NextResponse.json({ consent }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody, searchParamsToObject } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { createContact, listContacts } from "@/modules/contacts/contact.service";

interface ContactsRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  request: Request,
  context: ContactsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "contacts:read"
    );
    const url = new URL(request.url);
    const result = await listContacts(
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
  context: ContactsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "contacts:create"
    );
    const body = await parseJsonBody(request);
    const result = await createContact(authCtx, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


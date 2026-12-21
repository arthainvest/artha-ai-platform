import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  archiveContact,
  getContactById,
  updateContact,
} from "@/modules/contacts/contact.service";

interface ContactDetailRouteContext {
  params: Promise<{ organizationId: string; contactId: string }>;
}

export async function GET(
  _request: Request,
  context: ContactDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, contactId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "contacts:read"
    );
    const contact = await getContactById(authCtx, contactId);
    return NextResponse.json({ contact }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: ContactDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, contactId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "contacts:update"
    );
    const body = await parseJsonBody(request);
    const contact = await updateContact(authCtx, contactId, body);
    return NextResponse.json({ contact }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: ContactDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, contactId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "contacts:delete"
    );
    const contact = await archiveContact(authCtx, contactId);
    return NextResponse.json({ contact }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


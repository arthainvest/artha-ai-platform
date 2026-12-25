import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  removeOrganizationMember,
  updateOrganizationMember,
} from "@/modules/organizations/organization.admin";

interface MemberRouteContext {
  params: Promise<{ organizationId: string; membershipId: string }>;
}

export async function PATCH(
  request: Request,
  context: MemberRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, membershipId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "organization:members:manage"
    );
    const body = await parseJsonBody(request);
    const member = await updateOrganizationMember(authCtx, membershipId, body);
    return NextResponse.json({ member }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: MemberRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, membershipId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "organization:members:manage"
    );
    await removeOrganizationMember(authCtx, membershipId);
    return NextResponse.json({ removed: true }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


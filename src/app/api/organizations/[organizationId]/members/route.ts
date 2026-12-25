import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listOrganizationMembers } from "@/modules/organizations/organization.admin";

interface MembersRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  _request: Request,
  context: MembersRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "organization:members:read"
    );
    const members = await listOrganizationMembers(authCtx);
    return NextResponse.json({ members }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


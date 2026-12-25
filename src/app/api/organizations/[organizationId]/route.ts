import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import {
  authorizeOrganizationRequest,
  requireAuthenticatedUser,
} from "@/modules/authorization/authorization.service";
import { updateOrganizationSettings } from "@/modules/organizations/organization.admin";
import { getOrganizationForUser } from "@/modules/organizations/organization.service";

interface OrganizationRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  _request: Request,
  context: OrganizationRouteContext
): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser();
    const { organizationId } = await context.params;
    const organization = await getOrganizationForUser(user, organizationId);
    return NextResponse.json({ organization }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: OrganizationRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "organization:update"
    );
    const body = await parseJsonBody(request);
    const organization = await updateOrganizationSettings(authCtx, body);
    return NextResponse.json({ organization }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


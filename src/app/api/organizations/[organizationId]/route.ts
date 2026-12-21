import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requireAuthenticatedUser } from "@/modules/authorization/authorization.service";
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


import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { markAllNotificationsRead } from "@/modules/notifications/notification.service";

interface ReadAllRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function POST(
  _request: Request,
  context: ReadAllRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "notifications:manage_own"
    );
    const result = await markAllNotificationsRead(authCtx);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


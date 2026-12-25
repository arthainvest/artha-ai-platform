import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getUnreadNotificationCount } from "@/modules/notifications/notification.service";

interface UnreadCountRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  _request: Request,
  context: UnreadCountRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "notifications:read"
    );
    const unreadCount = await getUnreadNotificationCount(authCtx);
    return NextResponse.json({ unreadCount }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


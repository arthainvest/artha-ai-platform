import { NextResponse } from "next/server";
import { searchParamsToObject } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listUserNotifications } from "@/modules/notifications/notification.service";

interface NotificationsRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  request: Request,
  context: NotificationsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "notifications:read"
    );
    const url = new URL(request.url);
    const result = await listUserNotifications(
      authCtx,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { markNotificationRead } from "@/modules/notifications/notification.service";

interface NotificationActionContext {
  params: Promise<{ organizationId: string; notificationId: string }>;
}

export async function POST(
  _request: Request,
  context: NotificationActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, notificationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "notifications:manage_own"
    );
    const notification = await markNotificationRead(authCtx, notificationId);
    return NextResponse.json({ notification }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


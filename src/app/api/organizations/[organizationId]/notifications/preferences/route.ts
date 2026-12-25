import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getUserNotificationPreferences,
  updateUserNotificationPreferences,
} from "@/modules/notifications/notification.preferences";

interface PreferencesRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  _request: Request,
  context: PreferencesRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "notifications:read"
    );
    const preferences = await getUserNotificationPreferences(authCtx);
    return NextResponse.json({ preferences }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: PreferencesRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "notifications:manage_own"
    );
    const body = await parseJsonBody(request);
    const preferences = await updateUserNotificationPreferences(authCtx, body);
    return NextResponse.json({ preferences }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


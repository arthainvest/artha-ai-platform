import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getWidgetConfigForAdmin,
  updateWidgetConfigForAdmin,
} from "@/modules/widget/widget.service";

interface WidgetAdminContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  _request: Request,
  context: WidgetAdminContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "organization:read"
    );
    const widget = await getWidgetConfigForAdmin(authCtx);
    return NextResponse.json({ widget }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: WidgetAdminContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "organization:update"
    );
    const body = await parseJsonBody(request);
    const widget = await updateWidgetConfigForAdmin(authCtx, body);
    return NextResponse.json({ widget }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


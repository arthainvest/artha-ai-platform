import { NextResponse } from "next/server";
import { parseJsonBody, searchParamsToObject } from "@/lib/pagination";
import {
  addLeadNoteActivity,
  listLeadActivities,
} from "@/modules/activities/activity.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface LeadActivitiesRouteContext {
  params: Promise<{ organizationId: string; leadId: string }>;
}

export async function GET(
  request: Request,
  context: LeadActivitiesRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, leadId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "leads:read"
    );
    const url = new URL(request.url);
    const result = await listLeadActivities(
      authCtx,
      leadId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: LeadActivitiesRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, leadId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "leads:update"
    );
    const body = await parseJsonBody(request);
    const activity = await addLeadNoteActivity(authCtx, leadId, body);
    return NextResponse.json({ activity }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getTaskById, updateTask } from "@/modules/tasks/task.service";

interface TaskRouteContext {
  params: Promise<{ organizationId: string; taskId: string }>;
}

export async function GET(
  _request: Request,
  context: TaskRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, taskId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "tasks:read"
    );
    const task = await getTaskById(authCtx, taskId);
    return NextResponse.json({ task }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: TaskRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, taskId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "tasks:update"
    );
    const body = await parseJsonBody(request);
    const task = await updateTask(authCtx, taskId, body);
    return NextResponse.json({ task }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


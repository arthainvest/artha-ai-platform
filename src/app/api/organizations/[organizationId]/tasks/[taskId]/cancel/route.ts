import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { cancelTask } from "@/modules/tasks/task.service";

interface TaskActionContext {
  params: Promise<{ organizationId: string; taskId: string }>;
}

export async function POST(
  request: Request,
  context: TaskActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, taskId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "tasks:cancel"
    );
    const body = await parseJsonBody(request);
    const task = await cancelTask(authCtx, taskId, body);
    return NextResponse.json({ task }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


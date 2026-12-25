import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { assignAiAgentToChannel } from "@/modules/ai/ai.admin";

interface AiAgentAssignContext {
  params: Promise<{ organizationId: string; agentId: string }>;
}

export async function POST(
  request: Request,
  context: AiAgentAssignContext
): Promise<NextResponse> {
  try {
    const { organizationId, agentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "ai_agents:manage"
    );
    const body = await parseJsonBody(request);
    const assignment = await assignAiAgentToChannel(authCtx, agentId, body);
    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


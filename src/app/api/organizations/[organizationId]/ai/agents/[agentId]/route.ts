import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { updateOrganizationAiAgent } from "@/modules/ai/ai.admin";

interface AiAgentRouteContext {
  params: Promise<{ organizationId: string; agentId: string }>;
}

export async function PATCH(
  request: Request,
  context: AiAgentRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, agentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "ai_agents:manage"
    );
    const body = await parseJsonBody(request);
    const agent = await updateOrganizationAiAgent(authCtx, agentId, body);
    return NextResponse.json({ agent }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


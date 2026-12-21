import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listOrganizationAiAgents } from "@/modules/ai/ai.service";

interface AiAgentsRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  _request: Request,
  context: AiAgentsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "ai_agents:read"
    );
    const agents = await listOrganizationAiAgents(authCtx);
    return NextResponse.json({ agents }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


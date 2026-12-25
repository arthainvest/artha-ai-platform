import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { createOrganizationAiAgent } from "@/modules/ai/ai.admin";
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

export async function POST(
  request: Request,
  context: AiAgentsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "ai_agents:manage"
    );
    const body = await parseJsonBody(request);
    const agent = await createOrganizationAiAgent(authCtx, body);
    return NextResponse.json({ agent }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


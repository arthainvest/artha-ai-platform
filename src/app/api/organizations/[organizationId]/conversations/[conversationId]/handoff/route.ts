import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { handoffConversation } from "@/modules/handoff/handoff.service";

interface HandoffRouteContext {
  params: Promise<{ organizationId: string; conversationId: string }>;
}

export async function POST(
  request: Request,
  context: HandoffRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, conversationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "conversations:manage"
    );
    const body = await parseJsonBody(request);
    const result = await handoffConversation(authCtx, conversationId, body);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


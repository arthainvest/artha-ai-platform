import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { assignConversation } from "@/modules/conversations/conversation.service";

interface AssignRouteContext {
  params: Promise<{ organizationId: string; conversationId: string }>;
}

export async function POST(
  request: Request,
  context: AssignRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, conversationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "conversations:assign"
    );
    const body = await parseJsonBody(request);
    const conversation = await assignConversation(
      authCtx,
      conversationId,
      body
    );
    return NextResponse.json({ conversation }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


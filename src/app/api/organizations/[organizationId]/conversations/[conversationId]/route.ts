import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getConversationById,
  updateConversation,
} from "@/modules/conversations/conversation.service";

interface ConversationDetailRouteContext {
  params: Promise<{ organizationId: string; conversationId: string }>;
}

export async function GET(
  _request: Request,
  context: ConversationDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, conversationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "conversations:read"
    );
    const conversation = await getConversationById(authCtx, conversationId);
    return NextResponse.json({ conversation }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: ConversationDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, conversationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "conversations:manage"
    );
    const body = await parseJsonBody(request);
    const conversation = await updateConversation(
      authCtx,
      conversationId,
      body
    );
    return NextResponse.json({ conversation }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


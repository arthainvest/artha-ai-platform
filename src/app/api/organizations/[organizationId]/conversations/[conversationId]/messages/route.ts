import { NextResponse } from "next/server";
import { parseJsonBody, searchParamsToObject } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  listConversationMessages,
  sendAdvisorMessage,
} from "@/modules/messages/message.service";

interface MessagesRouteContext {
  params: Promise<{ organizationId: string; conversationId: string }>;
}

export async function GET(
  request: Request,
  context: MessagesRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, conversationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "conversations:read"
    );
    const url = new URL(request.url);
    const result = await listConversationMessages(
      authCtx,
      conversationId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: MessagesRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, conversationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "conversations:manage"
    );
    const body = await parseJsonBody(request);
    const result = await sendAdvisorMessage(authCtx, conversationId, body);
    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { resumeConversationAi } from "@/modules/handoff/handoff.service";

interface AiResumeRouteContext {
  params: Promise<{ organizationId: string; conversationId: string }>;
}

async function parseOptionalJson(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (!raw.trim()) {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError("Request body must be valid JSON");
  }
}

export async function POST(
  request: Request,
  context: AiResumeRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, conversationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "conversations:manage"
    );
    const body = await parseOptionalJson(request);
    const result = await resumeConversationAi(authCtx, conversationId, body);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


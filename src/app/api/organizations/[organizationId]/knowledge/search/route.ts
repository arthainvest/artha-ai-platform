import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { searchOrganizationKnowledge } from "@/modules/knowledge/knowledge.service";

interface SearchRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function POST(
  request: Request,
  context: SearchRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:read"
    );
    const body = await parseJsonBody(request);
    const result = await searchOrganizationKnowledge(authCtx, body);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { revokeKnowledgeApproval } from "@/modules/knowledge/knowledge.approval";

interface RevokeRouteContext {
  params: Promise<{ organizationId: string; documentId: string }>;
}

export async function POST(
  request: Request,
  context: RevokeRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:approve"
    );
    const body = await parseJsonBody(request);
    const document = await revokeKnowledgeApproval(authCtx, documentId, body);
    return NextResponse.json({ document }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


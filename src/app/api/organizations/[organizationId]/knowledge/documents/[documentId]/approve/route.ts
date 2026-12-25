import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { approveKnowledgeDocument } from "@/modules/knowledge/knowledge.approval";

interface ApproveRouteContext {
  params: Promise<{ organizationId: string; documentId: string }>;
}

export async function POST(
  _request: Request,
  context: ApproveRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:approve"
    );
    const document = await approveKnowledgeDocument(authCtx, documentId);
    return NextResponse.json({ document }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


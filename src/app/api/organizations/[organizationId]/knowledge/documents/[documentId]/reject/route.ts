import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { rejectKnowledgeDocument } from "@/modules/knowledge/knowledge.approval";

interface RejectRouteContext {
  params: Promise<{ organizationId: string; documentId: string }>;
}

export async function POST(
  request: Request,
  context: RejectRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:approve"
    );
    const body = await parseJsonBody(request);
    const document = await rejectKnowledgeDocument(authCtx, documentId, body);
    return NextResponse.json({ document }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { processKnowledgeDocument } from "@/modules/knowledge/knowledge.ingestion";

interface ProcessRouteContext {
  params: Promise<{ organizationId: string; documentId: string }>;
}

export async function POST(
  _request: Request,
  context: ProcessRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:manage"
    );
    const result = await processKnowledgeDocument(authCtx, documentId);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


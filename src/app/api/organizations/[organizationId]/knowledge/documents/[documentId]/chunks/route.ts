import { NextResponse } from "next/server";
import { searchParamsToObject } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listKnowledgeDocumentChunks } from "@/modules/knowledge/knowledge.service";

interface ChunksRouteContext {
  params: Promise<{ organizationId: string; documentId: string }>;
}

export async function GET(
  request: Request,
  context: ChunksRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:read"
    );
    const url = new URL(request.url);
    const result = await listKnowledgeDocumentChunks(
      authCtx,
      documentId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody, searchParamsToObject } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  createKnowledgeDocument,
  listKnowledgeDocuments,
} from "@/modules/knowledge/knowledge.service";

interface KnowledgeDocsRouteContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  request: Request,
  context: KnowledgeDocsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:read"
    );
    const url = new URL(request.url);
    const result = await listKnowledgeDocuments(
      authCtx,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: KnowledgeDocsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:manage"
    );
    const body = await parseJsonBody(request);
    const document = await createKnowledgeDocument(authCtx, body);
    return NextResponse.json({ document }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


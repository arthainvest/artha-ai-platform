import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  archiveKnowledgeDocument,
  getKnowledgeDocumentById,
  updateKnowledgeDocument,
} from "@/modules/knowledge/knowledge.service";

interface KnowledgeDocDetailContext {
  params: Promise<{ organizationId: string; documentId: string }>;
}

export async function GET(
  _request: Request,
  context: KnowledgeDocDetailContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:read"
    );
    const document = await getKnowledgeDocumentById(authCtx, documentId);
    return NextResponse.json({ document }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: KnowledgeDocDetailContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:manage"
    );
    const body = await parseJsonBody(request);
    const document = await updateKnowledgeDocument(authCtx, documentId, body);
    return NextResponse.json({ document }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: KnowledgeDocDetailContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:manage"
    );
    const document = await archiveKnowledgeDocument(authCtx, documentId);
    return NextResponse.json({ document }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


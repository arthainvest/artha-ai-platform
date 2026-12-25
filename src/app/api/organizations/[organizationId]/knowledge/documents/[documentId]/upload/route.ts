import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  ingestManualTextDocument,
  uploadKnowledgeFile,
} from "@/modules/knowledge/knowledge.ingestion";

interface UploadRouteContext {
  params: Promise<{ organizationId: string; documentId: string }>;
}

export async function POST(
  request: Request,
  context: UploadRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, documentId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "knowledge:manage"
    );

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        throw new ValidationError("Multipart field 'file' is required");
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const document = await uploadKnowledgeFile(authCtx, documentId, {
        filename: file.name,
        mimeType: file.type,
        buffer,
      });
      return NextResponse.json({ document }, { status: 200 });
    }

    const body = await parseJsonBody(request);
    const document = await ingestManualTextDocument(authCtx, documentId, body);
    return NextResponse.json({ document }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


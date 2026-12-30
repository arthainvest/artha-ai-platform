import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  listCredentialEvidenceMetadata,
  uploadCredentialEvidence,
} from "@/modules/credentials/credential.service";

interface EvidenceContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    credentialId: string;
  }>;
}

export async function GET(
  _request: Request,
  context: EvidenceContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, credentialId } =
      await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "credentials:read_evidence"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["evidence_list", authCtx.organization.id, authCtx.user.id],
    });
    const evidence = await listCredentialEvidenceMetadata(
      authCtx,
      professionalId,
      credentialId
    );
    return NextResponse.json({ evidence }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: EvidenceContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, credentialId } =
      await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "credentials:update"
    );
    await enforceRateLimit({
      category: "document_upload",
      identityParts: ["evidence_upload", authCtx.organization.id, authCtx.user.id],
    });

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new ValidationError("Multipart form field 'file' is required");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const evidence = await uploadCredentialEvidence(
      authCtx,
      professionalId,
      credentialId,
      {
        buffer,
        filename: file.name || "evidence",
        declaredMimeType: file.type || undefined,
      }
    );

    return NextResponse.json({ evidence }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


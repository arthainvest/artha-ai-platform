import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getCredentialDetail,
  updateCredentialDraft,
} from "@/modules/credentials/credential.service";

interface CredentialContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    credentialId: string;
  }>;
}

export async function GET(
  _request: Request,
  context: CredentialContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, credentialId } =
      await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "credentials:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["credential_get", authCtx.organization.id, authCtx.user.id],
    });
    const detail = await getCredentialDetail(
      authCtx,
      professionalId,
      credentialId
    );
    return NextResponse.json(detail, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: CredentialContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, credentialId } =
      await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "credentials:update"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["credential_patch", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const version = await updateCredentialDraft(
      authCtx,
      professionalId,
      credentialId,
      body
    );
    return NextResponse.json({ version }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


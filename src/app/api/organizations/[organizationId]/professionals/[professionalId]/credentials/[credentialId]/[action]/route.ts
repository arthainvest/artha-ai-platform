import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  NotFoundError,
  toErrorResponse,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import type { Permission } from "@/modules/authorization/permissions";
import {
  approveCredentialInternally,
  archiveCredential,
  rejectCredential,
  revokeCredential,
  submitCredentialForReview,
} from "@/modules/credentials/credential.service";

interface CredentialActionContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    credentialId: string;
    action: string;
  }>;
}

const ACTION_PERMISSIONS: Record<string, Permission> = {
  submit: "credentials:submit",
  approve: "credentials:review",
  reject: "credentials:review",
  revoke: "credentials:revoke",
  archive: "credentials:revoke",
};

export async function POST(
  request: Request,
  context: CredentialActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, credentialId, action } =
      await context.params;
    const perm = ACTION_PERMISSIONS[action];
    if (!perm) {
      throw new NotFoundError("Unsupported credential action");
    }

    const authCtx = await authorizeOrganizationRequest(organizationId, perm);
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        `credential_${action}`,
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });

    let body: unknown = {};
    try {
      body = await parseJsonBody(request);
    } catch {
      body = {};
    }

    if (action === "submit") {
      const version = await submitCredentialForReview(
        authCtx,
        professionalId,
        credentialId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }
    if (action === "approve") {
      const version = await approveCredentialInternally(
        authCtx,
        professionalId,
        credentialId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }
    if (action === "reject") {
      const version = await rejectCredential(
        authCtx,
        professionalId,
        credentialId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }
    if (action === "revoke") {
      const credential = await revokeCredential(
        authCtx,
        professionalId,
        credentialId,
        body
      );
      return NextResponse.json({ credential }, { status: 200 });
    }

    const credential = await archiveCredential(
      authCtx,
      professionalId,
      credentialId
    );
    return NextResponse.json({ credential }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


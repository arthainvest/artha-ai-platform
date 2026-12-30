import { NextResponse } from "next/server";
import { parseJsonBody, searchParamsToObject } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  createCredential,
  listCredentials,
} from "@/modules/credentials/credential.service";

interface CredentialsContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: CredentialsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "credentials:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["credentials_list", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await listCredentials(
      authCtx,
      professionalId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: CredentialsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "credentials:create"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["credentials_create", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const result = await createCredential(authCtx, professionalId, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


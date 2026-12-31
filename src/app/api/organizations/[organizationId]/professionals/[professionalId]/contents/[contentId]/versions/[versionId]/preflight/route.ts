import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getLatestPreflightForVersion,
  listPreflightHistory,
  runCompliancePreflight,
} from "@/modules/compliance/preflight.service";

interface PreflightContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    contentId: string;
    versionId: string;
  }>;
}

export async function GET(
  request: Request,
  context: PreflightContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId, versionId } =
      await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "compliance_preflight_get",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const url = new URL(request.url);
    if (url.searchParams.get("history") === "true") {
      const runs = await listPreflightHistory(
        authCtx,
        professionalId,
        contentId,
        versionId
      );
      return NextResponse.json({ runs }, { status: 200 });
    }
    const result = await getLatestPreflightForVersion(
      authCtx,
      professionalId,
      contentId,
      versionId
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: PreflightContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId, versionId } =
      await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:evaluate"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_preflight_run",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    let body: unknown = {};
    if (request.headers.get("content-length") !== "0") {
      try {
        body = await parseJsonBody(request);
      } catch {
        body = {};
      }
    }
    const result = await runCompliancePreflight(
      authCtx,
      professionalId,
      contentId,
      versionId,
      body
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


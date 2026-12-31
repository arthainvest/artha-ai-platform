import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  assertContentPublicationEligible,
  authorizeContentPublication,
} from "@/modules/compliance/publication.service";
import { CHANNEL_TYPES } from "@/modules/content/content.schemas";

interface PublicationContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    contentId: string;
    versionId: string;
  }>;
}

export async function GET(
  request: Request,
  context: PublicationContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, versionId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "compliance_pub_eligibility",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const url = new URL(request.url);
    const rawChannel = url.searchParams.get("channel") ?? "website";
    const channel = CHANNEL_TYPES.includes(
      rawChannel as (typeof CHANNEL_TYPES)[number]
    )
      ? (rawChannel as (typeof CHANNEL_TYPES)[number])
      : "website";
    const eligibility = await assertContentPublicationEligible(
      authCtx.organization.id,
      professionalId,
      versionId,
      channel
    );
    return NextResponse.json(eligibility, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: PublicationContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, contentId, versionId } =
      await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "content:authorize_publication"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_authorize_pub",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const body = await parseJsonBody(request);
    const authorization = await authorizeContentPublication(
      authCtx,
      professionalId,
      contentId,
      versionId,
      body
    );
    return NextResponse.json({ authorization }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


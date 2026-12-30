import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getTrustedProfessionalContext } from "@/modules/trust/trusted-context.service";
import { websiteDraftConfigSchema } from "@/modules/trust-pages/trust-page.schemas";
import {
  buildTrustPageSnapshot,
  getTrustPage,
} from "@/modules/trust-pages/trust-page.service";

interface TrustPageContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: TrustPageContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "trust_pages:preview"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["trust_page_preview", authCtx.organization.id, authCtx.user.id],
    });
    const page = await getTrustPage(authCtx, professionalId);
    const config = websiteDraftConfigSchema.parse(page.currentDraftConfig);
    const trustedContext = await getTrustedProfessionalContext(
      authCtx.organization.id,
      professionalId
    );
    const preview = buildTrustPageSnapshot({
      page,
      config,
      trustedContext,
      widgetPublicId: null,
    });
    return NextResponse.json({ preview }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


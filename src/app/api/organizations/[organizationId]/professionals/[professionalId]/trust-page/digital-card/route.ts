import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  buildDigitalBusinessCard,
  getPublicTrustPageBySlug,
} from "@/modules/trust-pages/public-profile.service";
import { getTrustPage } from "@/modules/trust-pages/trust-page.service";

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
      "trust_pages:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["trust_page_card", authCtx.organization.id, authCtx.user.id],
    });
    const page = await getTrustPage(authCtx, professionalId);
    const snapshot = await getPublicTrustPageBySlug(page.slug);
    const card = buildDigitalBusinessCard(page.publicId, snapshot);
    return NextResponse.json({ card }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


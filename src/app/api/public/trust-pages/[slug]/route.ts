import { NextResponse } from "next/server";
import {
  enforceRateLimit,
  extractTrustedClientIp,
} from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { getPublicTrustPageBySlug } from "@/modules/trust-pages/public-profile.service";

interface PublicSlugContext {
  params: Promise<{ slug: string }>;
}

export async function GET(
  request: Request,
  context: PublicSlugContext
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["public_trust_page", slug, ip],
    });
    const profile = await getPublicTrustPageBySlug(slug);
    return NextResponse.json(
      { profile },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=60, must-revalidate",
        },
      }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}


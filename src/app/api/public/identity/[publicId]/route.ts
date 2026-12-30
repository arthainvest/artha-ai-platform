import { NextResponse } from "next/server";
import {
  enforceRateLimit,
  extractTrustedClientIp,
} from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import {
  buildDigitalBusinessCard,
  resolvePublicIdentity,
} from "@/modules/trust-pages/public-profile.service";

interface PublicIdentityContext {
  params: Promise<{ publicId: string }>;
}

export async function GET(
  request: Request,
  context: PublicIdentityContext
): Promise<NextResponse> {
  try {
    const { publicId } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["public_identity", publicId, ip],
    });
    const resolved = await resolvePublicIdentity(publicId);
    const card = buildDigitalBusinessCard(resolved.publicId, resolved.snapshot);
    return NextResponse.json(
      {
        publicId: resolved.publicId,
        slug: resolved.slug,
        profileUrl: resolved.profileUrl,
        card,
      },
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


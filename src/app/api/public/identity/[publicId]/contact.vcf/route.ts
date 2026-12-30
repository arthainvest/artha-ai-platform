import { NextResponse } from "next/server";
import {
  enforceRateLimit,
  extractTrustedClientIp,
} from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import {
  buildVCardDocument,
  resolvePublicIdentity,
} from "@/modules/trust-pages/public-profile.service";

interface PublicVCardContext {
  params: Promise<{ publicId: string }>;
}

export async function GET(
  request: Request,
  context: PublicVCardContext
): Promise<NextResponse> {
  try {
    const { publicId } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["public_vcard", publicId, ip],
    });
    const resolved = await resolvePublicIdentity(publicId);
    const vcf = buildVCardDocument(resolved.publicId, resolved.snapshot);
    return new NextResponse(vcf, {
      status: 200,
      headers: {
        "Content-Type": "text/vcard; charset=utf-8",
        "Content-Disposition": `attachment; filename="${resolved.slug}.vcf"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { getEnv } from "@/config/env";
import {
  enforceRateLimit,
  extractTrustedClientIp,
} from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { resolvePublicIdentity } from "@/modules/trust-pages/public-profile.service";

interface PublicQrContext {
  params: Promise<{ publicId: string }>;
}

export async function GET(
  request: Request,
  context: PublicQrContext
): Promise<NextResponse> {
  try {
    const { publicId } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["public_qr", publicId, ip],
    });
    const resolved = await resolvePublicIdentity(publicId);
    const baseUrl = getEnv().PUBLIC_APP_BASE_URL.replace(/\/+$/, "");
    return NextResponse.json(
      {
        publicId: resolved.publicId,
        identityUrl: `${baseUrl}/api/public/identity/${resolved.publicId}`,
        format: "url_contract",
        pngSupported: false,
        note: "QR PNG rendering requires qrcode package installation in an online environment",
      },
      { status: 200 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}


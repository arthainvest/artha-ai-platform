import { NextResponse } from "next/server";
import {
  enforceRateLimit,
  extractTrustedClientIp,
} from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { getPublicBrandAssetBytes } from "@/modules/trust-pages/public-profile.service";

interface PublicAssetContext {
  params: Promise<{ slug: string; assetId: string }>;
}

export async function GET(
  request: Request,
  context: PublicAssetContext
): Promise<NextResponse> {
  try {
    const { slug, assetId } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["public_asset", slug, assetId, ip],
    });
    const asset = await getPublicBrandAssetBytes(slug, assetId);
    return new NextResponse(new Uint8Array(asset.buffer), {
      status: 200,
      headers: {
        "Content-Type": asset.mimeType,
        "Content-Disposition": `inline; filename="${asset.filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=60, must-revalidate",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}


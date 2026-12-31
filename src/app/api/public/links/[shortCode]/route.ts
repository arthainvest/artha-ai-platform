import { NextResponse } from "next/server";
import { enforceRateLimit, extractTrustedClientIp } from "@/lib/rate-limit";
import { resolveTrackedCampaignLink } from "@/modules/attribution/attribution.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";

interface TrackedLinkContext {
  params: Promise<{ shortCode: string }>;
}

export async function GET(
  request: Request,
  context: TrackedLinkContext
): Promise<NextResponse> {
  try {
    const { shortCode } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "read",
      identityParts: ["public_tracked_link", shortCode, ip],
    });
    const resolved = await resolveTrackedCampaignLink(shortCode);
    const origin = new URL(request.url).origin;
    return NextResponse.redirect(`${origin}${resolved.redirectPath}`, 302);
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit, extractTrustedClientIp } from "@/lib/rate-limit";
import { ingestPublicAnalyticsEvent } from "@/modules/analytics/analytics.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";

interface PublicEventContext {
  params: Promise<{ slug: string }>;
}

export async function POST(
  request: Request,
  context: PublicEventContext
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["public_analytics", slug, ip],
    });
    const body = await parseJsonBody(request);
    const result = await ingestPublicAnalyticsEvent(slug, body);
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


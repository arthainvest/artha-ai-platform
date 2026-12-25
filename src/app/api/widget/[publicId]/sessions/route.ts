import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import {
  enforceRateLimit,
  extractTrustedClientIp,
} from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { createAnonymousWidgetSession } from "@/modules/widget/widget.service";

interface WidgetPublicContext {
  params: Promise<{ publicId: string }>;
}

export async function POST(
  request: Request,
  context: WidgetPublicContext
): Promise<NextResponse> {
  try {
    const { publicId } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["session", publicId, ip],
    });

    const origin = request.headers.get("origin");
    let body: unknown = {};
    try {
      body = await parseJsonBody(request, 16384);
    } catch {
      body = {};
    }

    const result = await createAnonymousWidgetSession(publicId, origin, body);
    const headers: Record<string, string> = {};
    if (origin && result.allowedOrigins.includes(origin)) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Vary"] = "Origin";
    }

    return NextResponse.json(
      {
        sessionId: result.sessionId,
        token: result.token,
        expiresAt: result.expiresAt,
        welcomeMessage: result.welcomeMessage,
      },
      { status: 201, headers }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}


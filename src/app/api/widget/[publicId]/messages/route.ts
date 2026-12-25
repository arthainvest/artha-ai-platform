import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import {
  enforceRateLimit,
  extractTrustedClientIp,
} from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import {
  listWidgetSessionMessages,
  sendWidgetCustomerMessage,
} from "@/modules/widget/widget.service";

interface WidgetPublicContext {
  params: Promise<{ publicId: string }>;
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (!auth || !auth.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  return auth.slice(7).trim();
}

export async function GET(
  request: Request,
  context: WidgetPublicContext
): Promise<NextResponse> {
  try {
    const { publicId } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["messages_get", publicId, ip],
    });

    const messages = await listWidgetSessionMessages(
      publicId,
      extractBearerToken(request),
      request.headers.get("origin")
    );
    return NextResponse.json({ messages }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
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
      identityParts: ["messages_post", publicId, ip],
    });

    const body = await parseJsonBody(request, 16384);
    const message = await sendWidgetCustomerMessage(
      publicId,
      extractBearerToken(request),
      request.headers.get("origin"),
      body
    );
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


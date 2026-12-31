import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit, extractTrustedClientIp } from "@/lib/rate-limit";
import { bookPublicAppointment } from "@/modules/appointments/appointment.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";

interface PublicBookContext {
  params: Promise<{ slug: string }>;
}

export async function POST(
  request: Request,
  context: PublicBookContext
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["public_book", slug, ip],
    });
    const body = await parseJsonBody(request);
    const result = await bookPublicAppointment(slug, body);
    return NextResponse.json(result, {
      status: 201,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}


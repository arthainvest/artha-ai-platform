import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit, extractTrustedClientIp } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { submitPublicEnquiry } from "@/modules/enquiries/enquiry.service";

interface PublicEnquiryContext {
  params: Promise<{ slug: string }>;
}

export async function POST(
  request: Request,
  context: PublicEnquiryContext
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "widget_public",
      identityParts: ["public_enquiry", slug, ip],
    });
    const body = await parseJsonBody(request);
    const result = await submitPublicEnquiry(slug, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


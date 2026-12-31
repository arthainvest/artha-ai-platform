import { NextResponse } from "next/server";
import { enforceRateLimit, extractTrustedClientIp } from "@/lib/rate-limit";
import { getAvailableAppointmentSlots } from "@/modules/appointments/availability.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { resolveEligiblePublishedTrustPage } from "@/modules/enquiries/enquiry.service";

interface PublicAvailabilityContext {
  params: Promise<{ slug: string }>;
}

export async function GET(
  request: Request,
  context: PublicAvailabilityContext
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "read",
      identityParts: ["public_availability", slug, ip],
    });
    const target = await resolveEligiblePublishedTrustPage(slug);
    const url = new URL(request.url);
    const result = await getAvailableAppointmentSlots({
      organizationId: target.page.organizationId,
      professionalId: target.page.professionalId,
      rawQuery: {
        appointmentTypeId: url.searchParams.get("appointmentTypeId"),
        fromDate: url.searchParams.get("fromDate"),
        toDate: url.searchParams.get("toDate"),
      },
      publicOnly: true,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


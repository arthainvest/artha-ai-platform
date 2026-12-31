import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { withTenantContext } from "@/db/rls";
import { appointmentTypes } from "@/db/schema/appointments";
import { enforceRateLimit, extractTrustedClientIp } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { resolveEligiblePublishedTrustPage } from "@/modules/enquiries/enquiry.service";

interface PublicApptTypesContext {
  params: Promise<{ slug: string }>;
}

export async function GET(
  request: Request,
  context: PublicApptTypesContext
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "read",
      identityParts: ["public_appt_types", slug, ip],
    });
    const target = await resolveEligiblePublishedTrustPage(slug);
    const db = getDb();
    const types = await withTenantContext(
      db,
      target.page.organizationId,
      (tx) =>
        tx
          .select({
            id: appointmentTypes.id,
            slug: appointmentTypes.slug,
            name: appointmentTypes.name,
            description: appointmentTypes.description,
            durationMinutes: appointmentTypes.durationMinutes,
            mode: appointmentTypes.mode,
            minNoticeMinutes: appointmentTypes.minNoticeMinutes,
            maxHorizonDays: appointmentTypes.maxHorizonDays,
          })
          .from(appointmentTypes)
          .where(
            and(
              eq(appointmentTypes.organizationId, target.page.organizationId),
              eq(appointmentTypes.professionalId, target.page.professionalId),
              eq(appointmentTypes.isActive, true),
              eq(appointmentTypes.isPublicBookable, true)
            )
          )
    );
    return NextResponse.json({ appointmentTypes: types }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


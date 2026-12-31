import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { withTenantContext } from "@/db/rls";
import { appointmentTypes } from "@/db/schema/appointments";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAppointmentType } from "@/modules/appointments/availability.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";

interface ApptTypesContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: ApptTypesContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "availability:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["appt_types_list", authCtx.organization.id, authCtx.user.id],
    });
    const profId = professionalIdParamSchema.parse(professionalId);
    const items = await withTenantContext(getDb(), authCtx.organization.id, (tx) =>
      tx
        .select()
        .from(appointmentTypes)
        .where(
          and(
            eq(appointmentTypes.organizationId, authCtx.organization.id),
            eq(appointmentTypes.professionalId, profId)
          )
        )
    );
    return NextResponse.json({ appointmentTypes: items }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: ApptTypesContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "appointment_types:manage"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["appt_types_create", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const appointmentType = await createAppointmentType(
      authCtx,
      professionalId,
      body
    );
    return NextResponse.json({ appointmentType }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


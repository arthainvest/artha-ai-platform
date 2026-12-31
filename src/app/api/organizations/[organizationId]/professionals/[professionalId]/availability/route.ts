import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  createAvailabilityException,
  createAvailabilityRule,
  getAvailableAppointmentSlots,
} from "@/modules/appointments/availability.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface AvailabilityContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: AvailabilityContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "availability:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["availability_get", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await getAvailableAppointmentSlots({
      organizationId: authCtx.organization.id,
      professionalId,
      rawQuery: {
        appointmentTypeId: url.searchParams.get("appointmentTypeId"),
        fromDate: url.searchParams.get("fromDate"),
        toDate: url.searchParams.get("toDate"),
      },
      publicOnly: false,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: AvailabilityContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "availability:manage"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["availability_set", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") ?? "rule";
    const body = await parseJsonBody(request);
    if (kind === "exception") {
      const exception = await createAvailabilityException(
        authCtx,
        professionalId,
        body
      );
      return NextResponse.json({ exception }, { status: 201 });
    }
    const rule = await createAvailabilityRule(authCtx, professionalId, body);
    return NextResponse.json({ rule }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


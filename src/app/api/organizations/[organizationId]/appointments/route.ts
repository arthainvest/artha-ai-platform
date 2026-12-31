import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  bookManualAppointment,
  listAppointments,
} from "@/modules/appointments/appointment.service";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface AppointmentsContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  request: Request,
  context: AppointmentsContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "appointments:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["appointments_list", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await listAppointments(authCtx, {
      professionalId: url.searchParams.get("professionalId") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: AppointmentsContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "appointments:create"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["appointments_create", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const professionalId = url.searchParams.get("professionalId");
    if (!professionalId) {
      throw new ValidationError("professionalId query parameter is required");
    }
    const body = await parseJsonBody(request);
    const appointment = await bookManualAppointment(
      authCtx,
      professionalId,
      body
    );
    return NextResponse.json({ appointment }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


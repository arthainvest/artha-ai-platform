import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit, extractTrustedClientIp } from "@/lib/rate-limit";
import {
  cancelAppointment,
  rescheduleAppointmentAtomic,
  resolveAppointmentByManagementToken,
} from "@/modules/appointments/appointment.service";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";

interface ManageTokenContext {
  params: Promise<{ token: string }>;
}

const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

export async function GET(
  request: Request,
  context: ManageTokenContext
): Promise<NextResponse> {
  try {
    const { token } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "read",
      identityParts: ["public_appt_manage_get", ip],
    });
    const appointment = await resolveAppointmentByManagementToken(token);
    return NextResponse.json(
      { appointment },
      { status: 200, headers: SECURITY_HEADERS }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: ManageTokenContext
): Promise<NextResponse> {
  try {
    const { token } = await context.params;
    const ip = extractTrustedClientIp(request);
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["public_appt_manage_post", ip],
    });
    const appt = await resolveAppointmentByManagementToken(token);
    const url = new URL(request.url);
    const action = url.searchParams.get("action");
    const body = await parseJsonBody(request);

    if (action === "cancel") {
      const cancelled = await cancelAppointment({
        organizationId: appt.organizationId,
        appointmentId: appt.id,
        actorUserId: null,
        actorType: "customer_token",
        rawBody: body,
      });
      return NextResponse.json(
        { appointment: cancelled },
        { status: 200, headers: SECURITY_HEADERS }
      );
    }

    if (action === "reschedule") {
      const rescheduled = await rescheduleAppointmentAtomic({
        organizationId: appt.organizationId,
        appointmentId: appt.id,
        actorUserId: null,
        actorType: "customer_token",
        rawBody: body,
      });
      return NextResponse.json(
        { appointment: rescheduled },
        { status: 200, headers: SECURITY_HEADERS }
      );
    }

    throw new ValidationError("action must be cancel or reschedule");
  } catch (error) {
    return toErrorResponse(error);
  }
}


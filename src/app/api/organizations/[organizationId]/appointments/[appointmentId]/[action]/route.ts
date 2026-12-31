import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  cancelAppointment,
  rescheduleAppointmentAtomic,
  updateAppointmentOutcome,
} from "@/modules/appointments/appointment.service";
import {
  NotFoundError,
  toErrorResponse,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface AppointmentActionContext {
  params: Promise<{
    organizationId: string;
    appointmentId: string;
    action: string;
  }>;
}

export async function POST(
  request: Request,
  context: AppointmentActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, appointmentId, action } = await context.params;

    if (action === "reschedule") {
      const authCtx = await authorizeOrganizationRequest(
        organizationId,
        "appointments:reschedule"
      );
      await enforceRateLimit({
        category: "mutation",
        identityParts: ["appt_reschedule", authCtx.organization.id, authCtx.user.id],
      });
      const body = await parseJsonBody(request);
      const appointment = await rescheduleAppointmentAtomic({
        organizationId: authCtx.organization.id,
        appointmentId,
        actorUserId: authCtx.user.id,
        actorType: "professional",
        rawBody: body,
      });
      return NextResponse.json({ appointment }, { status: 200 });
    }

    if (action === "cancel") {
      const authCtx = await authorizeOrganizationRequest(
        organizationId,
        "appointments:cancel"
      );
      await enforceRateLimit({
        category: "mutation",
        identityParts: ["appt_cancel", authCtx.organization.id, authCtx.user.id],
      });
      const body = await parseJsonBody(request);
      const appointment = await cancelAppointment({
        organizationId: authCtx.organization.id,
        appointmentId,
        actorUserId: authCtx.user.id,
        actorType: "professional",
        rawBody: body,
      });
      return NextResponse.json({ appointment }, { status: 200 });
    }

    if (action === "complete" || action === "no-show" || action === "confirm") {
      const perm =
        action === "complete" || action === "no-show"
          ? "appointments:complete"
          : "appointments:update";
      const authCtx = await authorizeOrganizationRequest(organizationId, perm);
      await enforceRateLimit({
        category: "mutation",
        identityParts: [`appt_${action}`, authCtx.organization.id, authCtx.user.id],
      });
      const outcome =
        action === "complete"
          ? "completed"
          : action === "no-show"
            ? "no_show"
            : "confirmed";
      const appointment = await updateAppointmentOutcome(
        authCtx,
        appointmentId,
        outcome
      );
      return NextResponse.json({ appointment }, { status: 200 });
    }

    throw new NotFoundError(`Unknown appointment action: ${action}`);
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  NotFoundError,
  toErrorResponse,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import type { Permission } from "@/modules/authorization/permissions";
import {
  approveTestimonial,
  rejectTestimonial,
  submitTestimonial,
  withdrawTestimonial,
} from "@/modules/testimonials/testimonial.service";

interface TestimonialActionContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    testimonialId: string;
    action: string;
  }>;
}

const ACTION_PERMS: Record<string, Permission> = {
  submit: "testimonials:manage",
  approve: "testimonials:review",
  reject: "testimonials:review",
  withdraw: "testimonials:review",
};

export async function POST(
  request: Request,
  context: TestimonialActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, testimonialId, action } =
      await context.params;
    const perm = ACTION_PERMS[action];
    if (!perm) {
      throw new NotFoundError("Unsupported testimonial action");
    }

    const authCtx = await authorizeOrganizationRequest(organizationId, perm);
    await enforceRateLimit({
      category: "mutation",
      identityParts: [`testimonial_${action}`, authCtx.organization.id, authCtx.user.id],
    });

    let body: unknown = {};
    try {
      body = await parseJsonBody(request);
    } catch {
      body = {};
    }

    if (action === "submit") {
      const testimonial = await submitTestimonial(
        authCtx,
        professionalId,
        testimonialId
      );
      return NextResponse.json({ testimonial }, { status: 200 });
    }
    if (action === "approve") {
      const testimonial = await approveTestimonial(
        authCtx,
        professionalId,
        testimonialId,
        body
      );
      return NextResponse.json({ testimonial }, { status: 200 });
    }
    if (action === "reject") {
      const testimonial = await rejectTestimonial(
        authCtx,
        professionalId,
        testimonialId,
        body
      );
      return NextResponse.json({ testimonial }, { status: 200 });
    }

    const testimonial = await withdrawTestimonial(
      authCtx,
      professionalId,
      testimonialId
    );
    return NextResponse.json({ testimonial }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


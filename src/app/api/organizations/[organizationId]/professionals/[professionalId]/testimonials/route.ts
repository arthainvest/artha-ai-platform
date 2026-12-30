import { NextResponse } from "next/server";
import { parseJsonBody, searchParamsToObject } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  createTestimonial,
  listTestimonials,
} from "@/modules/testimonials/testimonial.service";

interface TestimonialsContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: TestimonialsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "testimonials:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["testimonials_list", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await listTestimonials(
      authCtx,
      professionalId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: TestimonialsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "testimonials:manage"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["testimonials_create", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const testimonial = await createTestimonial(authCtx, professionalId, body);
    return NextResponse.json({ testimonial }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


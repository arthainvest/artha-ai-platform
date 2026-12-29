import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  getBrandPassportSummary,
  initializeBrandPassport,
} from "@/modules/brand-passport/brand-passport.service";

interface BrandPassportContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: BrandPassportContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_passport:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["brand_passport_get", authCtx.organization.id, authCtx.user.id],
    });
    const result = await getBrandPassportSummary(authCtx, professionalId);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: BrandPassportContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_passport:create"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["brand_passport_init", authCtx.organization.id, authCtx.user.id],
    });
    let body: unknown = {};
    try {
      body = await parseJsonBody(request);
    } catch {
      body = {};
    }
    const result = await initializeBrandPassport(authCtx, professionalId, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


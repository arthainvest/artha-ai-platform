import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  createOrganizationPolicyRestriction,
  PLATFORM_BASELINE_POLICY_RULES,
  resolveApplicablePolicies,
} from "@/modules/compliance/policy.registry";

interface PoliciesContext {
  params: Promise<{ organizationId: string }>;
}

export async function GET(
  _request: Request,
  context: PoliciesContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance_policies:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "compliance_policies_get",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const policyPack = await resolveApplicablePolicies(
      authCtx.organization.id,
      "mfd"
    );
    return NextResponse.json(
      {
        policyPack,
        baselineRules: PLATFORM_BASELINE_POLICY_RULES,
      },
      { status: 200 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: PoliciesContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "compliance_policies:manage"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [
        "compliance_policies_create",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const body = await parseJsonBody(request);
    const result = await createOrganizationPolicyRestriction(authCtx, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


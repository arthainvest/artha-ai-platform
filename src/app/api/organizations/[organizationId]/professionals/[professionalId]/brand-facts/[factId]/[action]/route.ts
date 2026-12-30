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
  approveBrandFactVersion,
  rejectBrandFactVersion,
  submitBrandFactVersion,
  withdrawBrandFact,
} from "@/modules/brand-facts/brand-fact.service";

interface FactActionContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    factId: string;
    action: string;
  }>;
}

const ACTION_PERMS: Record<string, Permission> = {
  submit: "brand_facts:manage",
  approve: "brand_facts:review",
  reject: "brand_facts:review",
  withdraw: "brand_facts:review",
};

export async function POST(
  request: Request,
  context: FactActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, factId, action } =
      await context.params;
    const perm = ACTION_PERMS[action];
    if (!perm) {
      throw new NotFoundError("Unsupported brand fact action");
    }

    const authCtx = await authorizeOrganizationRequest(organizationId, perm);
    await enforceRateLimit({
      category: "mutation",
      identityParts: [`brand_fact_${action}`, authCtx.organization.id, authCtx.user.id],
    });

    let body: unknown = {};
    try {
      body = await parseJsonBody(request);
    } catch {
      body = {};
    }

    if (action === "submit") {
      const version = await submitBrandFactVersion(
        authCtx,
        professionalId,
        factId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }
    if (action === "approve") {
      const version = await approveBrandFactVersion(
        authCtx,
        professionalId,
        factId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }
    if (action === "reject") {
      const version = await rejectBrandFactVersion(
        authCtx,
        professionalId,
        factId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }

    const fact = await withdrawBrandFact(authCtx, professionalId, factId);
    return NextResponse.json({ fact }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


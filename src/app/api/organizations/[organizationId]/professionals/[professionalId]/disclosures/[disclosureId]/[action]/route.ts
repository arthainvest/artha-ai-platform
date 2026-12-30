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
  approveDisclosureVersion,
  rejectDisclosureVersion,
  submitDisclosureVersion,
  withdrawDisclosure,
} from "@/modules/disclosures/disclosure.service";

interface DisclosureActionContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    disclosureId: string;
    action: string;
  }>;
}

const ACTION_PERMS: Record<string, Permission> = {
  submit: "disclosures:manage",
  approve: "disclosures:review",
  reject: "disclosures:review",
  withdraw: "disclosures:review",
};

export async function POST(
  request: Request,
  context: DisclosureActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, disclosureId, action } =
      await context.params;
    const perm = ACTION_PERMS[action];
    if (!perm) {
      throw new NotFoundError("Unsupported disclosure action");
    }

    const authCtx = await authorizeOrganizationRequest(organizationId, perm);
    await enforceRateLimit({
      category: "mutation",
      identityParts: [`disclosure_${action}`, authCtx.organization.id, authCtx.user.id],
    });

    let body: unknown = {};
    try {
      body = await parseJsonBody(request);
    } catch {
      body = {};
    }

    if (action === "submit") {
      const version = await submitDisclosureVersion(
        authCtx,
        professionalId,
        disclosureId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }
    if (action === "approve") {
      const version = await approveDisclosureVersion(
        authCtx,
        professionalId,
        disclosureId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }
    if (action === "reject") {
      const version = await rejectDisclosureVersion(
        authCtx,
        professionalId,
        disclosureId,
        body
      );
      return NextResponse.json({ version }, { status: 200 });
    }

    const disclosure = await withdrawDisclosure(
      authCtx,
      professionalId,
      disclosureId
    );
    return NextResponse.json({ disclosure }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


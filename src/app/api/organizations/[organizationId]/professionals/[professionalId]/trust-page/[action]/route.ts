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
  archiveTrustPage,
  publishTrustPage,
  unpublishTrustPage,
} from "@/modules/trust-pages/trust-page.service";

interface TrustPageActionContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    action: string;
  }>;
}

const ACTION_PERMS: Record<string, Permission> = {
  publish: "trust_pages:publish",
  unpublish: "trust_pages:unpublish",
  archive: "trust_pages:archive",
};

export async function POST(
  request: Request,
  context: TrustPageActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, action } = await context.params;
    const perm = ACTION_PERMS[action];
    if (!perm) {
      throw new NotFoundError("Unsupported Trust Page action");
    }

    const authCtx = await authorizeOrganizationRequest(organizationId, perm);
    await enforceRateLimit({
      category: "mutation",
      identityParts: [`trust_page_${action}`, authCtx.organization.id, authCtx.user.id],
    });

    let body: unknown = {};
    try {
      body = await parseJsonBody(request);
    } catch {
      body = {};
    }

    if (action === "publish") {
      const result = await publishTrustPage(authCtx, professionalId, body);
      return NextResponse.json(result, { status: 200 });
    }
    if (action === "unpublish") {
      const trustPage = await unpublishTrustPage(authCtx, professionalId);
      return NextResponse.json({ trustPage }, { status: 200 });
    }

    const trustPage = await archiveTrustPage(authCtx, professionalId);
    return NextResponse.json({ trustPage }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


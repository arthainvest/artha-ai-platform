import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { organizationIdSchema } from "@/modules/organizations/organization.schemas";
import { setOrganizationEntitlement } from "@/modules/platform-admin/entitlements.service";
import { requirePlatformActor } from "@/modules/platform-admin/platform.auth";
import { suspendOrRestoreOrganization } from "@/modules/platform-admin/platform-admin.service";

interface PlatformOrgContext {
  params: Promise<{ organizationId: string }>;
}

export async function POST(
  request: Request,
  context: PlatformOrgContext
): Promise<NextResponse> {
  try {
    const { organizationId } = await context.params;
    const orgId = organizationIdSchema.parse(organizationId);
    const url = new URL(request.url);
    const action = url.searchParams.get("action") ?? "entitlement";
    const body = await parseJsonBody(request);

    if (action === "suspend" || action === "restore") {
      const actor = await requirePlatformActor("platform:organizations_manage");
      await enforceRateLimit({
        category: "mutation",
        identityParts: [`platform_org_${action}`, actor.user.id],
      });
      const organization = await suspendOrRestoreOrganization(
        actor,
        orgId,
        action === "suspend" ? "suspended" : "active",
        body
      );
      return NextResponse.json({ organization }, { status: 200 });
    }

    if (action === "entitlement") {
      const actor = await requirePlatformActor("platform:entitlements_manage");
      await enforceRateLimit({
        category: "mutation",
        identityParts: ["platform_entitlement_set", actor.user.id],
      });
      const entitlement = await setOrganizationEntitlement(actor, orgId, body);
      return NextResponse.json({ entitlement }, { status: 200 });
    }

    throw new ValidationError("action must be suspend, restore, or entitlement");
  } catch (error) {
    return toErrorResponse(error);
  }
}


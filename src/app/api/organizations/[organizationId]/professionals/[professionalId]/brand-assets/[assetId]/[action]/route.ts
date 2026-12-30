import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  NotFoundError,
  toErrorResponse,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  approveBrandAssetPublicEligibility,
  revokeBrandAsset,
} from "@/modules/brand-assets/brand-asset.service";

interface AssetActionContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    assetId: string;
    action: string;
  }>;
}

export async function POST(
  _request: Request,
  context: AssetActionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, assetId, action } =
      await context.params;
    if (action !== "approve" && action !== "revoke") {
      throw new NotFoundError("Unsupported brand asset action");
    }

    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_assets:review"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: [`brand_asset_${action}`, authCtx.organization.id, authCtx.user.id],
    });

    const asset =
      action === "approve"
        ? await approveBrandAssetPublicEligibility(
            authCtx,
            professionalId,
            assetId
          )
        : await revokeBrandAsset(authCtx, professionalId, assetId);

    return NextResponse.json({ asset }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { searchParamsToObject } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  listBrandAssets,
  uploadBrandAsset,
  type BrandAssetType,
} from "@/modules/brand-assets/brand-asset.service";

interface AssetsContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: AssetsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_assets:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["brand_assets_list", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await listBrandAssets(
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
  context: AssetsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_assets:manage"
    );
    await enforceRateLimit({
      category: "document_upload",
      identityParts: ["brand_asset_upload", authCtx.organization.id, authCtx.user.id],
    });

    const formData = await request.formData();
    const file = formData.get("file");
    const assetType = formData.get("assetType");
    const altText = formData.get("altText");

    if (!(file instanceof File) || typeof assetType !== "string") {
      throw new ValidationError(
        "Multipart fields 'file' and 'assetType' are required"
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const asset = await uploadBrandAsset(authCtx, professionalId, {
      assetType: assetType as BrandAssetType,
      altText: typeof altText === "string" ? altText : null,
      buffer,
      filename: file.name || "asset",
      declaredMimeType: file.type || undefined,
    });

    return NextResponse.json({ asset }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


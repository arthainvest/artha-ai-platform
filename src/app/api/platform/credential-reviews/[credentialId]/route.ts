import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requirePlatformActor } from "@/modules/platform-admin/platform.auth";
import { decidePlatformCredentialReview } from "@/modules/platform-admin/platform-admin.service";

interface PlatformCredReviewContext {
  params: Promise<{ credentialId: string }>;
}

export async function POST(
  request: Request,
  context: PlatformCredReviewContext
): Promise<NextResponse> {
  try {
    const { credentialId } = await context.params;
    const actor = await requirePlatformActor("platform:credential_reviews_decide");
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["platform_cred_decide", actor.user.id],
    });
    const body = await parseJsonBody(request);
    const credentialVersion = await decidePlatformCredentialReview(
      actor,
      credentialId,
      body
    );
    return NextResponse.json({ credentialVersion }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


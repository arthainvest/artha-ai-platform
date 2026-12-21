import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { NextRequest, NextResponse } from "next/server";
import { getClerkWebhookSecret } from "@/config/env";
import { extractVerifiedClerkIdentity } from "@/lib/auth/clerk";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import {
  deactivateIdentityByExternalId,
  syncVerifiedIdentity,
} from "@/modules/identity/identity.service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  let signingSecret: string;
  try {
    signingSecret = getClerkWebhookSecret();
  } catch (error) {
    return toErrorResponse(error);
  }

  let evt: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    evt = await verifyWebhook(request, { signingSecret });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_WEBHOOK_SIGNATURE",
          message: "Webhook signature verification failed",
        },
      },
      { status: 400 }
    );
  }

  try {
    if (evt.type === "user.created" || evt.type === "user.updated") {
      const identity = extractVerifiedClerkIdentity({
        id: evt.data.id,
        firstName: evt.data.first_name,
        lastName: evt.data.last_name,
        username: evt.data.username,
        primaryEmailAddressId: evt.data.primary_email_address_id,
        emailAddresses: (evt.data.email_addresses ?? []).map((e) => ({
          id: e.id,
          emailAddress: e.email_address,
          verification: e.verification
            ? { status: e.verification.status }
            : null,
        })),
      });

      if (identity.emailVerified && identity.email) {
        await syncVerifiedIdentity(identity);
      }
    } else if (evt.type === "user.deleted" && evt.data.id) {
      await deactivateIdentityByExternalId(evt.data.id);
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

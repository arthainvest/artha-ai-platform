import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { NextRequest, NextResponse } from "next/server";
import { getClerkWebhookSecret } from "@/config/env";
import { getDb } from "@/db";
import { processedWebhookEvents } from "@/db/schema/security";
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

  const svixId = request.headers.get("svix-id");

  try {
    if (svixId) {
      const db = getDb();
      const inserted = await db
        .insert(processedWebhookEvents)
        .values({
          provider: "clerk",
          eventId: svixId,
          eventType: evt.type,
        })
        .onConflictDoNothing({
          target: [
            processedWebhookEvents.provider,
            processedWebhookEvents.eventId,
          ],
        })
        .returning({ id: processedWebhookEvents.id });

      if (inserted.length === 0) {
        return NextResponse.json(
          { received: true, deduplicated: true },
          { status: 200 }
        );
      }
    }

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

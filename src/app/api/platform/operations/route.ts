import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { requirePlatformActor } from "@/modules/platform-admin/platform.auth";
import {
  getPlatformOperationalSummary,
  retryFailedAutomationRun,
} from "@/modules/platform-admin/platform-admin.service";

const retrySchema = z.object({
  organizationId: z.string().uuid(),
  runId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
});

export async function GET(): Promise<NextResponse> {
  try {
    const actor = await requirePlatformActor("platform:operations_read");
    await enforceRateLimit({
      category: "read",
      identityParts: ["platform_ops_summary", actor.user.id],
    });
    const summary = await getPlatformOperationalSummary(actor);
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const actor = await requirePlatformActor("platform:operations_retry");
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["platform_ops_retry", actor.user.id],
    });
    const body = await parseJsonBody(request);
    const parsed = retrySchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
    }
    const run = await retryFailedAutomationRun(
      actor,
      parsed.data.organizationId,
      parsed.data.runId,
      parsed.data.reason
    );
    return NextResponse.json({ run }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


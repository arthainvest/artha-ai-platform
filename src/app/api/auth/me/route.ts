import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requireAuthenticatedUser } from "@/modules/authorization/authorization.service";

export async function GET(): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser();
    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


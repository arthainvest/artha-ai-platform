import { NextResponse } from "next/server";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { requireAuthenticatedUser } from "@/modules/authorization/authorization.service";
import {
  createOrganization,
  listUserOrganizations,
} from "@/modules/organizations/organization.service";

export async function GET(): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser();
    const organizations = await listUserOrganizations(user);
    return NextResponse.json({ organizations }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON");
    }

    const organization = await createOrganization(user, body);
    return NextResponse.json({ organization }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


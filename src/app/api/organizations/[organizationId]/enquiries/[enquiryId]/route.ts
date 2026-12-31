import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getEnquiryDetails } from "@/modules/enquiries/enquiry.service";

interface EnquiryDetailContext {
  params: Promise<{ organizationId: string; enquiryId: string }>;
}

export async function GET(
  _request: Request,
  context: EnquiryDetailContext
): Promise<NextResponse> {
  try {
    const { organizationId, enquiryId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "enquiries:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["enquiry_get", authCtx.organization.id, authCtx.user.id],
    });
    const enquiry = await getEnquiryDetails(authCtx, enquiryId);
    return NextResponse.json({ enquiry }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  archiveAutomationRule,
  getAutomationRuleById,
  updateAutomationRule,
} from "@/modules/automations/automation.service";

interface AutomationDetailContext {
  params: Promise<{ organizationId: string; automationId: string }>;
}

export async function GET(
  _request: Request,
  context: AutomationDetailContext
): Promise<NextResponse> {
  try {
    const { organizationId, automationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:read"
    );
    const rule = await getAutomationRuleById(authCtx, automationId);
    return NextResponse.json({ rule }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: AutomationDetailContext
): Promise<NextResponse> {
  try {
    const { organizationId, automationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:manage"
    );
    const body = await parseJsonBody(request);
    const rule = await updateAutomationRule(authCtx, automationId, body);
    return NextResponse.json({ rule }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: AutomationDetailContext
): Promise<NextResponse> {
  try {
    const { organizationId, automationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:manage"
    );
    const rule = await archiveAutomationRule(authCtx, automationId);
    return NextResponse.json({ rule }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}


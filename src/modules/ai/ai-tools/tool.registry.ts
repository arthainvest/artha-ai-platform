import { z } from "zod";
import type { Permission } from "@/modules/authorization/permissions";
import { hasPermission } from "@/modules/authorization/roles";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  type AiToolName,
  proposeLeadUpdateArgsSchema,
  type ProposedToolCall,
} from "../ai.schemas";
import type { AiConversationContext } from "../ai.types";

const emptyArgsSchema = z.object({}).strict();

const proposeFollowUpTaskArgsSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).optional(),
    suggestedDueInDays: z.number().int().min(1).max(90).default(2),
  })
  .strict();

const requestHumanHandoffArgsSchema = z
  .object({
    reason: z.string().trim().min(3).max(400),
  })
  .strict();

interface ToolDefinition {
  name: AiToolName;
  requiredPermission: Permission;
  kind: "read_only" | "proposal" | "escalation";
  schema: z.ZodType;
}

const TOOL_DEFINITIONS: Readonly<Record<AiToolName, ToolDefinition>> = {
  get_conversation_summary: {
    name: "get_conversation_summary",
    requiredPermission: "conversations:read",
    kind: "read_only",
    schema: emptyArgsSchema,
  },
  get_contact_summary: {
    name: "get_contact_summary",
    requiredPermission: "contacts:read",
    kind: "read_only",
    schema: emptyArgsSchema,
  },
  get_lead_summary: {
    name: "get_lead_summary",
    requiredPermission: "leads:read",
    kind: "read_only",
    schema: emptyArgsSchema,
  },
  propose_lead_update: {
    name: "propose_lead_update",
    requiredPermission: "leads:update",
    kind: "proposal",
    schema: proposeLeadUpdateArgsSchema,
  },
  propose_follow_up_task: {
    name: "propose_follow_up_task",
    requiredPermission: "tasks:create",
    kind: "proposal",
    schema: proposeFollowUpTaskArgsSchema,
  },
  request_human_handoff: {
    name: "request_human_handoff",
    requiredPermission: "conversations:manage",
    kind: "escalation",
    schema: requestHumanHandoffArgsSchema,
  },
};

export interface EvaluatedToolResult {
  tool: AiToolName;
  status: "executed" | "proposed" | "rejected";
  reason?: string;
  data?: Record<string, unknown>;
}

/**
 * Validates and authorizes model-proposed tool calls against the server-side
 * RBAC context. Consequential CRM mutations are returned as proposals requiring
 * explicit approval; read-only tools return scoped summaries only.
 */
export function evaluateProposedTools(
  authContext: AuthorizedRequestContext,
  aiContext: AiConversationContext,
  proposedTools: readonly ProposedToolCall[]
): EvaluatedToolResult[] {
  return proposedTools.map((call) => {
    const def = TOOL_DEFINITIONS[call.tool];
    if (!def) {
      return {
        tool: call.tool,
        status: "rejected",
        reason: "Unknown tool",
      };
    }

    if (!hasPermission(authContext.role, def.requiredPermission)) {
      return {
        tool: call.tool,
        status: "rejected",
        reason: `Caller lacks required permission: ${def.requiredPermission}`,
      };
    }

    const parsedArgs = def.schema.safeParse(call.arguments);
    if (!parsedArgs.success) {
      return {
        tool: call.tool,
        status: "rejected",
        reason: parsedArgs.error.issues.map((i) => i.message).join("; "),
      };
    }

    if (def.kind === "read_only") {
      if (call.tool === "get_conversation_summary") {
        return {
          tool: call.tool,
          status: "executed",
          data: { conversation: aiContext.conversation },
        };
      }
      if (call.tool === "get_contact_summary") {
        return {
          tool: call.tool,
          status: "executed",
          data: { contact: aiContext.contact },
        };
      }
      return {
        tool: call.tool,
        status: "executed",
        data: { lead: aiContext.lead },
      };
    }

    return {
      tool: call.tool,
      status: "proposed",
      data: parsedArgs.data as Record<string, unknown>,
    };
  });
}


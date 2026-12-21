import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import type { AiModelStructuredOutput, ProposedToolCall } from "../ai.schemas";
import type { AiConversationContext } from "../ai.types";
import {
  evaluateProposedTools,
  type EvaluatedToolResult,
} from "./tool.registry";

export type { EvaluatedToolResult };
export type { AiModelStructuredOutput };

export function evaluateToolResultList(
  authContext: AuthorizedRequestContext,
  aiContext: AiConversationContext,
  proposedTools: readonly ProposedToolCall[]
): EvaluatedToolResult[] {
  return evaluateProposedTools(authContext, aiContext, proposedTools);
}

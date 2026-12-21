import { getDb, type Database } from "@/db";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  type OrchestratorDeps,
  type ProcessConversationAiResult,
  processConversationWithAi,
} from "./ai.orchestrator";
import { listAiAgentsForOrganization } from "./ai.repository";
import type { SafeAiAgent } from "./ai.types";

export async function listOrganizationAiAgents(
  context: AuthorizedRequestContext,
  db: Database = getDb()
): Promise<SafeAiAgent[]> {
  return listAiAgentsForOrganization(db, context.organization.id);
}

export async function runConversationAi(
  context: AuthorizedRequestContext,
  conversationId: string,
  rawRequest: unknown,
  deps?: OrchestratorDeps
): Promise<ProcessConversationAiResult> {
  return processConversationWithAi(context, conversationId, rawRequest, deps);
}


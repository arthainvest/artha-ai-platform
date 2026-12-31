import { and, desc, eq } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  complianceFindings,
  compliancePreflightRuns,
} from "@/db/schema/compliance";
import { contentProjects, contentVersions } from "@/db/schema/content";
import type { AiProvider } from "@/modules/ai/ai.providers/ai-provider.interface";
import { getAiProvider } from "@/modules/ai/ai.providers/provider.registry";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { computeBrandContentHash } from "@/modules/brand-passport/brand-passport.repository";
import { contentIdParamSchema } from "@/modules/content/content.schemas";
import { resolveApplicableDisclosures } from "@/modules/disclosures/disclosure.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import { getTrustedProfessionalContext } from "@/modules/trust/trusted-context.service";
import type { VerticalIdentifier } from "@/modules/verticals/vertical.types";
import { runPreflightSchema, versionIdParamSchema } from "./compliance.schemas";
import { resolveApplicablePolicies } from "./policy.registry";
import {
  evaluateComplianceRules,
  type StructuredFindingInput,
} from "./rule-engine";

export type CompliancePreflightRunRecord =
  typeof compliancePreflightRuns.$inferSelect;
export type ComplianceFindingRecord = typeof complianceFindings.$inferSelect;

export interface PreflightDeps {
  db?: Database;
  aiProvider?: AiProvider;
}

export async function runCompliancePreflight(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  rawVersionId: string,
  rawBody: unknown,
  deps: PreflightDeps = {}
) {
  const env = getEnv();
  if (!env.COMPLIANCE_PREFLIGHT_ENABLED) {
    throw new UnprocessableEntityError("Compliance preflight is disabled");
  }

  const db = deps.db ?? getDb();
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const contentId = contentIdParamSchema.parse(rawContentId);
  const versionId = versionIdParamSchema.parse(rawVersionId);
  const parsed = runPreflightSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);

  if (parsed.data.idempotencyKey) {
    const existing = await withTenantContext(db, ctx.organization.id, (tx) =>
      tx
        .select()
        .from(compliancePreflightRuns)
        .where(
          and(
            eq(compliancePreflightRuns.organizationId, ctx.organization.id),
            eq(compliancePreflightRuns.contentVersionId, versionId),
            eq(
              compliancePreflightRuns.idempotencyKey,
              parsed.data.idempotencyKey!
            )
          )
        )
        .limit(1)
    );
    if (existing[0]) {
      const findings = await withTenantContext(db, ctx.organization.id, (tx) =>
        tx
          .select()
          .from(complianceFindings)
          .where(eq(complianceFindings.preflightRunId, existing[0]!.id))
      );
      return { run: existing[0]!, findings };
    }
  }

  const [projectRow, versionRow] = await withTenantContext(
    db,
    ctx.organization.id,
    async (tx) => {
      const [p] = await tx
        .select()
        .from(contentProjects)
        .where(
          and(
            eq(contentProjects.organizationId, ctx.organization.id),
            eq(contentProjects.professionalId, profId),
            eq(contentProjects.id, contentId)
          )
        )
        .limit(1);
      if (!p) return [null, null] as const;
      const [v] = await tx
        .select()
        .from(contentVersions)
        .where(
          and(
            eq(contentVersions.organizationId, ctx.organization.id),
            eq(contentVersions.contentProjectId, p.id),
            eq(contentVersions.id, versionId)
          )
        )
        .limit(1);
      return [p, v ?? null] as const;
    }
  );

  if (!projectRow || !versionRow) {
    throw new NotFoundError("Content project or version not found");
  }

  // Verify immutable version content hash integrity
  const recomputedHash = computeBrandContentHash({
    schemaVersion: 1,
    profileData: versionRow.contentPayload,
    brandPreferences: {},
    communicationPreferences: {},
  });
  if (recomputedHash !== versionRow.contentHash) {
    throw new UnprocessableEntityError(
      "Content version integrity check failed: contentHash mismatch"
    );
  }

  const vertical = prof.vertical as VerticalIdentifier;
  let trustedContext;
  let policyPack;
  let disclosureRes;

  try {
    [trustedContext, policyPack, disclosureRes] = await Promise.all([
      getTrustedProfessionalContext(ctx.organization.id, profId, { db }),
      resolveApplicablePolicies(ctx.organization.id, vertical, db),
      resolveApplicableDisclosures(
        {
          organizationId: ctx.organization.id,
          professionalId: profId,
          vertical,
          language: projectRow.language,
          contentCategory: projectRow.contentType,
          channel: projectRow.targetChannel,
        },
        db
      ),
    ]);
  } catch {
    // Fail safely on dependency/policy resolution error — never classify as GREEN
    return await withTenantContext(db, ctx.organization.id, async (tx) => {
      const [failedRun] = await tx
        .insert(compliancePreflightRuns)
        .values({
          organizationId: ctx.organization.id,
          professionalId: profId,
          contentProjectId: projectRow.id,
          contentVersionId: versionRow.id,
          contentHash: versionRow.contentHash,
          policyVersionIds: [],
          dependencyFingerprint: "unavailable",
          classification: "red",
          executionStatus: "unavailable",
          safeReasonCode: "DEPENDENCY_RESOLUTION_UNAVAILABLE",
          advisoryAiUsed: false,
          idempotencyKey: parsed.data.idempotencyKey ?? null,
          requestedBy: ctx.user.id,
        })
        .returning();

      await recordAuditLog(tx, {
        organizationId: ctx.organization.id,
        actorUserId: ctx.user.id,
        action: "compliance_preflight_failed",
        resourceType: "compliance_preflight_run",
        resourceId: failedRun!.id,
        metadata: {
          contentVersionId: versionRow.id,
          safeReasonCode: "DEPENDENCY_RESOLUTION_UNAVAILABLE",
        },
      });

      await publishDomainEvent(tx, {
        organizationId: ctx.organization.id,
        eventType: "compliance.preflight_failed",
        aggregateType: "compliance_preflight_run",
        aggregateId: failedRun!.id,
        actorUserId: ctx.user.id,
        payload: {
          preflightRunId: failedRun!.id,
          contentVersionId: versionRow.id,
          executionStatus: "unavailable",
        },
      });

      return { run: failedRun!, findings: [] as ComplianceFindingRecord[] };
    });
  }

  const payload = versionRow.contentPayload;
  const title =
    typeof payload.title === "string" ? payload.title : projectRow.title;
  const bodyText = typeof payload.bodyText === "string" ? payload.bodyText : "";
  const callToAction =
    typeof payload.callToAction === "string" ? payload.callToAction : null;
  const disclosuresApplied = Array.isArray(payload.disclosuresApplied)
    ? (payload.disclosuresApplied as Array<Record<string, unknown>>)
    : [];

  const ruleResult = evaluateComplianceRules({
    title,
    bodyText,
    callToAction,
    disclosuresApplied,
    applicableDisclosures: disclosureRes.applicableDisclosures,
    trustedContext,
    policyPack,
    provenance: versionRow.provenance,
  });

  const findingsToInsert: StructuredFindingInput[] = [...ruleResult.findings];
  let classification = ruleResult.classification;
  let advisoryAiUsed = false;
  let advisoryModel: string | null = null;

  if (parsed.data.includeAdvisoryAi && env.COMPLIANCE_AI_ADVISORY_ENABLED) {
    try {
      const provider = deps.aiProvider ?? getAiProvider("anthropic");
      const res = await provider.generateResponse({
        model: env.ANTHROPIC_DEFAULT_MODEL,
        systemPrompt:
          "You are an advisory financial content reviewer. Output JSON { warnings: string[] } for borderline wording only. Never approve content.",
        messages: [{ role: "user", content: `${title}\n\n${bodyText.slice(0, 4000)}` }],
        maxTokens: 300,
        temperature: 0.1,
        timeoutMs: 10000,
      });
      advisoryAiUsed = true;
      advisoryModel = res.model;
      const match = res.rawText.match(/\{[\s\S]*\}/);
      if (match) {
        const aiJson = JSON.parse(match[0]) as { warnings?: unknown };
        if (Array.isArray(aiJson.warnings)) {
          for (const w of aiJson.warnings.slice(0, 5)) {
            if (typeof w === "string" && w.trim().length > 0) {
              findingsToInsert.push({
                ruleId: "AI-ADV-001",
                ruleVersion: "1.0.0",
                category: "advisory_tone_review",
                severity: "warning",
                isBlocking: false,
                affectedField: "bodyText",
                safeExcerpt: null,
                explanation: w.trim().slice(0, 300),
                remediationGuidance: "Review advisory note before approval.",
                sourceRef: null,
                acknowledgementEligible: true,
              });
              if (classification === "green") {
                classification = "amber";
              }
            }
          }
        }
      }
    } catch {
      // Advisory AI failure does not override deterministic rules
    }
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [run] = await tx
      .insert(compliancePreflightRuns)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        contentProjectId: projectRow.id,
        contentVersionId: versionRow.id,
        contentHash: versionRow.contentHash,
        policyVersionIds: policyPack.policyVersionIds,
        dependencyFingerprint: trustedContext.contextFingerprint,
        classification,
        executionStatus: "completed",
        advisoryAiUsed,
        advisoryModel,
        idempotencyKey: parsed.data.idempotencyKey ?? null,
        requestedBy: ctx.user.id,
      })
      .returning();

    let insertedFindings: ComplianceFindingRecord[] = [];
    if (findingsToInsert.length > 0) {
      insertedFindings = await tx
        .insert(complianceFindings)
        .values(
          findingsToInsert.map((f) => ({
            organizationId: ctx.organization.id,
            preflightRunId: run!.id,
            ...f,
          }))
        )
        .returning();
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "compliance_preflight_completed",
      resourceType: "compliance_preflight_run",
      resourceId: run!.id,
      metadata: {
        contentVersionId: versionRow.id,
        classification: run!.classification,
        findingCount: insertedFindings.length,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "compliance.preflight_completed",
      aggregateType: "compliance_preflight_run",
      aggregateId: run!.id,
      actorUserId: ctx.user.id,
      payload: {
        preflightRunId: run!.id,
        contentVersionId: versionRow.id,
        classification: run!.classification,
        findingCount: insertedFindings.length,
      },
    });

    return { run: run!, findings: insertedFindings };
  });
}

export async function getLatestPreflightForVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  rawVersionId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  contentIdParamSchema.parse(rawContentId);
  const versionId = versionIdParamSchema.parse(rawVersionId);

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [run] = await tx
      .select()
      .from(compliancePreflightRuns)
      .where(
        and(
          eq(compliancePreflightRuns.organizationId, ctx.organization.id),
          eq(compliancePreflightRuns.professionalId, profId),
          eq(compliancePreflightRuns.contentVersionId, versionId)
        )
      )
      .orderBy(desc(compliancePreflightRuns.createdAt))
      .limit(1);

    if (!run) {
      throw new NotFoundError("No preflight evaluation found for this version");
    }

    const findings = await tx
      .select()
      .from(complianceFindings)
      .where(
        and(
          eq(complianceFindings.organizationId, ctx.organization.id),
          eq(complianceFindings.preflightRunId, run.id)
        )
      );

    return { run, findings };
  });
}

export async function listPreflightHistory(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  rawVersionId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  contentIdParamSchema.parse(rawContentId);
  const versionId = versionIdParamSchema.parse(rawVersionId);

  return withTenantContext(db, ctx.organization.id, (tx) =>
    tx
      .select()
      .from(compliancePreflightRuns)
      .where(
        and(
          eq(compliancePreflightRuns.organizationId, ctx.organization.id),
          eq(compliancePreflightRuns.professionalId, profId),
          eq(compliancePreflightRuns.contentVersionId, versionId)
        )
      )
      .orderBy(desc(compliancePreflightRuns.createdAt))
  );
}


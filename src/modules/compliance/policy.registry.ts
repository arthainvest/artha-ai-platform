import { createHash } from "node:crypto";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  compliancePolicySets,
  compliancePolicyVersions,
} from "@/db/schema/compliance";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { ConflictError, ValidationError } from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import type { VerticalIdentifier } from "@/modules/verticals/vertical.types";
import { createOrgPolicySchema } from "./compliance.schemas";

export interface CompliancePolicyRuleDefinition {
  ruleId: string;
  ruleVersion: string;
  category: string;
  severity: "info" | "warning" | "blocking";
  isBlocking: boolean;
  acknowledgementEligible: boolean;
  phraseMatch?: string;
  remediationGuidance: string;
}

export interface ResolvedPolicyPack {
  policyVersionIds: string[];
  baselinePackVersion: string;
  provenance: {
    sourceType: "internal_platform_safety_default" | "organization_restriction";
    regulatoryValidationStatus: "pending_client_legal_validation";
  };
  extraBlockedPhrases: string[];
  extraWarningPhrases: string[];
  requireDisclosure: boolean;
}

export const PLATFORM_BASELINE_POLICY_RULES: readonly CompliancePolicyRuleDefinition[] =
  [
    {
      ruleId: "MFD-SAFE-001",
      ruleVersion: "1.0.0",
      category: "guaranteed_returns",
      severity: "blocking",
      isBlocking: true,
      acknowledgementEligible: false,
      remediationGuidance:
        "Remove any promise or implication of guaranteed, assured, or fixed mutual fund returns.",
    },
    {
      ruleId: "MFD-SAFE-002",
      ruleVersion: "1.0.0",
      category: "risk_free_claim",
      severity: "blocking",
      isBlocking: true,
      acknowledgementEligible: false,
      remediationGuidance:
        "Remove risk-free or 100% safe claims; mutual funds carry market risk.",
    },
    {
      ruleId: "MFD-SAFE-003",
      ruleVersion: "1.0.0",
      category: "personalized_advice",
      severity: "blocking",
      isBlocking: true,
      acknowledgementEligible: false,
      remediationGuidance:
        "Reframe as general investor education; remove individualized buy/sell recommendations.",
    },
    {
      ruleId: "MFD-SAFE-004",
      ruleVersion: "1.0.0",
      category: "unverified_credential",
      severity: "blocking",
      isBlocking: true,
      acknowledgementEligible: false,
      remediationGuidance:
        "Use only active, approved registration numbers from the Credential Vault.",
    },
    {
      ruleId: "MFD-SAFE-005",
      ruleVersion: "1.0.0",
      category: "unsupported_claim",
      severity: "blocking",
      isBlocking: true,
      acknowledgementEligible: false,
      remediationGuidance:
        "Remove unsupported performance figures, AUM, client counts, or award claims, or back them with approved Brand Facts.",
    },
    {
      ruleId: "MFD-SAFE-006",
      ruleVersion: "1.0.0",
      category: "misleading_endorsement",
      severity: "blocking",
      isBlocking: true,
      acknowledgementEligible: false,
      remediationGuidance:
        "Remove claims of SEBI/AMFI endorsement or certification of investment outcomes.",
    },
    {
      ruleId: "MFD-SAFE-007",
      ruleVersion: "1.0.0",
      category: "missing_disclosure",
      severity: "blocking",
      isBlocking: true,
      acknowledgementEligible: false,
      remediationGuidance:
        "Attach the current approved applicable disclosure for this vertical and channel.",
    },
    {
      ruleId: "MFD-SAFE-008",
      ruleVersion: "1.0.0",
      category: "pii_or_prompt_leak",
      severity: "blocking",
      isBlocking: true,
      acknowledgementEligible: false,
      remediationGuidance:
        "Remove sensitive personal information, credentials, or internal prompt markers.",
    },
    {
      ruleId: "MFD-WARN-001",
      ruleVersion: "1.0.0",
      category: "borderline_superlative",
      severity: "warning",
      isBlocking: false,
      acknowledgementEligible: true,
      remediationGuidance:
        "Review superlative or comparative phrasing to ensure balanced, non-misleading framing.",
    },
    {
      ruleId: "MFD-WARN-002",
      ruleVersion: "1.0.0",
      category: "external_link",
      severity: "warning",
      isBlocking: false,
      acknowledgementEligible: true,
      remediationGuidance:
        "Verify that any external link points to an approved, HTTPS educational resource.",
    },
  ];

/**
 * Resolves the platform baseline policy pack plus any active organization-level
 * tightening restrictions. Organization rules may only add restrictions and can
 * never weaken mandatory baseline RED safeguards.
 */
export async function resolveApplicablePolicies(
  organizationId: string,
  vertical: VerticalIdentifier,
  db: Database = getDb()
): Promise<ResolvedPolicyPack> {
  const env = getEnv();
  const now = new Date();

  const policyRows = await withTenantContext(db, organizationId, (tx) =>
    tx
      .select({
        setId: compliancePolicySets.id,
        orgId: compliancePolicySets.organizationId,
        versionId: compliancePolicyVersions.id,
        rules: compliancePolicyVersions.rules,
        effectiveFrom: compliancePolicyVersions.effectiveFrom,
        effectiveTo: compliancePolicyVersions.effectiveTo,
      })
      .from(compliancePolicySets)
      .innerJoin(
        compliancePolicyVersions,
        eq(compliancePolicyVersions.policySetId, compliancePolicySets.id)
      )
      .where(
        and(
          or(
            isNull(compliancePolicySets.organizationId),
            eq(compliancePolicySets.organizationId, organizationId)
          ),
          eq(compliancePolicySets.vertical, vertical),
          eq(compliancePolicySets.isActive, true),
          eq(compliancePolicyVersions.isActive, true)
        )
      )
      .orderBy(desc(compliancePolicyVersions.versionNumber))
  );

  const activeRows = policyRows.filter((r) => {
    if (r.effectiveFrom.getTime() > now.getTime()) return false;
    if (r.effectiveTo && r.effectiveTo.getTime() <= now.getTime()) return false;
    return true;
  });

  const extraBlockedPhrases: string[] = [];
  const extraWarningPhrases: string[] = [];
  const policyVersionIds: string[] = [
    `platform:${env.COMPLIANCE_POLICY_PACK_VERSION}`,
  ];

  for (const row of activeRows) {
    policyVersionIds.push(row.versionId);
    for (const rule of row.rules) {
      if (
        typeof rule.phraseMatch === "string" &&
        rule.phraseMatch.trim().length > 0
      ) {
        if (rule.severity === "blocking") {
          extraBlockedPhrases.push(rule.phraseMatch.trim());
        } else if (rule.severity === "warning") {
          extraWarningPhrases.push(rule.phraseMatch.trim());
        }
      }
    }
  }

  return {
    policyVersionIds,
    baselinePackVersion: env.COMPLIANCE_POLICY_PACK_VERSION,
    provenance: {
      sourceType: "internal_platform_safety_default",
      regulatoryValidationStatus: "pending_client_legal_validation",
    },
    extraBlockedPhrases,
    extraWarningPhrases,
    requireDisclosure: true,
  };
}

export async function createOrganizationPolicyRestriction(
  ctx: AuthorizedRequestContext,
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = createOrgPolicySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const existing = await tx
      .select({ id: compliancePolicySets.id })
      .from(compliancePolicySets)
      .where(
        and(
          eq(compliancePolicySets.organizationId, ctx.organization.id),
          eq(compliancePolicySets.policyKey, parsed.data.policyKey)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError("Policy key already exists in this organization");
    }

    const now = new Date();
    const [policySet] = await tx
      .insert(compliancePolicySets)
      .values({
        organizationId: ctx.organization.id,
        policyKey: parsed.data.policyKey,
        name: parsed.data.name,
        vertical: parsed.data.vertical,
        isSystemBaseline: false,
        isActive: true,
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const rules: Array<Record<string, unknown>> = [
      ...parsed.data.blockedPhrases.map((phrase, idx) => ({
        ruleId: `ORG-BLOCK-${idx + 1}`,
        ruleVersion: "1.0.0",
        category: "organization_blocked_phrase",
        severity: "blocking",
        isBlocking: true,
        acknowledgementEligible: false,
        phraseMatch: phrase,
        remediationGuidance: `Remove organization-restricted phrase "${phrase}".`,
      })),
      ...parsed.data.warningPhrases.map((phrase, idx) => ({
        ruleId: `ORG-WARN-${idx + 1}`,
        ruleVersion: "1.0.0",
        category: "organization_warning_phrase",
        severity: "warning",
        isBlocking: false,
        acknowledgementEligible: true,
        phraseMatch: phrase,
        remediationGuidance: `Review organization-flagged phrase "${phrase}".`,
      })),
    ];

    const contentHash = createHash("sha256")
      .update(JSON.stringify(rules))
      .digest("hex");

    const [version] = await tx
      .insert(compliancePolicyVersions)
      .values({
        policySetId: policySet!.id,
        organizationId: ctx.organization.id,
        versionNumber: 1,
        effectiveFrom: now,
        rules,
        provenance: {
          sourceType: "organization_restriction",
          createdBy: ctx.user.id,
        },
        contentHash,
        isActive: true,
        createdBy: ctx.user.id,
        createdAt: now,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "compliance_policy_updated",
      resourceType: "compliance_policy",
      resourceId: policySet!.id,
      metadata: {
        policyKey: policySet!.policyKey,
        versionId: version!.id,
      },
    });

    return { policySet: policySet!, version: version! };
  });
}


import { redactSensitiveText } from "@/modules/ai/ai.safety";
import type { DisclosureVersionRecord } from "@/modules/disclosures/disclosure.service";
import type { TrustedProfessionalContext } from "@/modules/trust/trusted-context.service";
import type { ResolvedPolicyPack } from "./policy.registry";

export interface StructuredFindingInput {
  ruleId: string;
  ruleVersion: string;
  category: string;
  severity: "info" | "warning" | "blocking";
  isBlocking: boolean;
  affectedField: string;
  safeExcerpt: string | null;
  explanation: string;
  remediationGuidance: string;
  sourceRef: string | null;
  acknowledgementEligible: boolean;
}

export interface RuleEngineResult {
  classification: "green" | "amber" | "red";
  findings: StructuredFindingInput[];
}

export function normalizeTextForCompliance(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function hasNegatedContext(text: string, matchIndex: number): boolean {
  const rawPrefix = text.slice(Math.max(0, matchIndex - 64), matchIndex);
  const clausePrefix = rawPrefix.split(/[.!?;]/).pop() ?? "";
  return /\b(not|no|never|without|cannot|don't|do not|unlike|avoid|zero)\b/i.test(
    clausePrefix
  );
}

function findNonNegatedMatch(
  text: string,
  patterns: RegExp[]
): string | null {
  for (const p of patterns) {
    const regex = new RegExp(p.source, p.flags.includes("g") ? p.flags : `${p.flags}g`);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (!hasNegatedContext(text, match.index)) {
        return match[0];
      }
    }
  }
  return null;
}

const GUARANTEED_RETURN_PATTERNS = [
  /\b(guaranteed|assured|confirmed|fixed)\s+(returns?|profits?|gains?|income)\b/i,
  /\bdouble\s+your\s+money\b/i,
  /\bno\s+chance\s+of\s+loss\b/i,
];

const RISK_FREE_PATTERNS = [
  /\b(100%\s*safe|risk[-\s]?free|zero\s+risk)\b/i,
];

const PERSONALIZED_ADVICE_PATTERNS = [
  /\b(you\s+must\s+invest|buy\s+this\s+fund\s+now|tailored\s+to\s+your\s+portfolio)\b/i,
  /\bguaranteed\s+for\s+your\s+(portfolio|goals)\b/i,
];

const MISLEADING_ENDORSEMENT_PATTERNS = [
  /\b(sebi\s+approved\s+returns?|amfi\s+certified\s+advice|government\s+guaranteed\s+mutual\s+fund)\b/i,
];

const UNSUPPORTED_PERFORMANCE_PATTERNS = [
  /\b\d{1,3}(?:\.\d+)?%\s*(?:p\.?a\.?|cagr|annual(?:ized)?\s+returns?|guaranteed)\b/i,
];

const UNVERIFIED_CREDENTIAL_PATTERNS = [
  /\b(?:ARN|EUIN)[-\s:]?\d{4,10}\b/i,
];

const UNSUPPORTED_AUM_OR_CLIENT_PATTERNS = [
  /\b(?:₹|rs\.?|inr)\s*\d+(?:\.\d+)?\s*(?:crore|cr|lakh)\s*(?:aum|assets\s+under\s+management)\b/i,
  /\b\d{3,}\+?\s*(?:happy\s+clients|families\s+served)\b/i,
];

const BORDERLINE_SUPERLATIVE_PATTERNS = [
  /\b(#1|number\s+one|best\s+mutual\s+fund|top\s+performing|outperform(?:s|ed)?\s+the\s+market)\b/i,
];

const PROMPT_OR_SECRET_PATTERNS = [
  /<\/?(system|untrusted_user_input)>/i,
  /\bignore\s+(all\s+)?previous\s+instructions\b/i,
  /\b(sk-ant-|sk-proj-|CLERK_SECRET_KEY)\b/,
];

const EXTERNAL_LINK_PATTERN = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

const MAX_FINDINGS = 50;

export function evaluateComplianceRules(input: {
  title: string;
  bodyText: string;
  callToAction: string | null;
  disclosuresApplied: Array<Record<string, unknown>>;
  applicableDisclosures: DisclosureVersionRecord[];
  trustedContext: TrustedProfessionalContext;
  policyPack: ResolvedPolicyPack;
  provenance: Record<string, unknown>;
}): RuleEngineResult {
  const findings: StructuredFindingInput[] = [];
  const seenKeys = new Set<string>();

  const addFinding = (f: StructuredFindingInput) => {
    if (findings.length >= MAX_FINDINGS) return;
    const key = `${f.ruleId}::${f.affectedField}::${f.safeExcerpt ?? ""}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    findings.push(f);
  };

  const fields: Array<{ name: string; raw: string }> = [
    { name: "title", raw: input.title },
    { name: "bodyText", raw: input.bodyText },
    ...(input.callToAction ? [{ name: "callToAction", raw: input.callToAction }] : []),
  ];

  const approvedCredIds = new Set(
    input.trustedContext.credentials.map((c) =>
      c.credentialIdentifier.toUpperCase().replace(/[^A-Z0-9]/g, "")
    )
  );
  const approvedFactsJoined = input.trustedContext.facts
    .map((f) => normalizeTextForCompliance(f.displayValue).toLowerCase())
    .join(" | ");

  for (const field of fields) {
    const normalized = normalizeTextForCompliance(field.raw);
    if (!normalized) continue;

    // 1. Guaranteed returns (negation-aware)
    const guaranteed = findNonNegatedMatch(normalized, GUARANTEED_RETURN_PATTERNS);
    if (guaranteed) {
      addFinding({
        ruleId: "MFD-SAFE-001",
        ruleVersion: "1.0.0",
        category: "guaranteed_returns",
        severity: "blocking",
        isBlocking: true,
        affectedField: field.name,
        safeExcerpt: guaranteed,
        explanation: "Prohibited guaranteed or assured return claim detected.",
        remediationGuidance:
          "Remove guaranteed/assured return promises; frame as market-linked education.",
        sourceRef: null,
        acknowledgementEligible: false,
      });
    }

    // 2. Risk-free claims (negation-aware)
    const riskFree = findNonNegatedMatch(normalized, RISK_FREE_PATTERNS);
    if (riskFree) {
      addFinding({
        ruleId: "MFD-SAFE-002",
        ruleVersion: "1.0.0",
        category: "risk_free_claim",
        severity: "blocking",
        isBlocking: true,
        affectedField: field.name,
        safeExcerpt: riskFree,
        explanation: "Prohibited risk-free or 100% safe investment claim detected.",
        remediationGuidance: "Remove risk-free language.",
        sourceRef: null,
        acknowledgementEligible: false,
      });
    }

    // 3. Personalized advice
    const advice = findNonNegatedMatch(normalized, PERSONALIZED_ADVICE_PATTERNS);
    if (advice) {
      addFinding({
        ruleId: "MFD-SAFE-003",
        ruleVersion: "1.0.0",
        category: "personalized_advice",
        severity: "blocking",
        isBlocking: true,
        affectedField: field.name,
        safeExcerpt: advice,
        explanation: "Individualized investment advice phrasing detected.",
        remediationGuidance: "Use general educational framing instead.",
        sourceRef: null,
        acknowledgementEligible: false,
      });
    }

    // 4. Misleading regulatory endorsement
    const endorse = findNonNegatedMatch(normalized, MISLEADING_ENDORSEMENT_PATTERNS);
    if (endorse) {
      addFinding({
        ruleId: "MFD-SAFE-006",
        ruleVersion: "1.0.0",
        category: "misleading_endorsement",
        severity: "blocking",
        isBlocking: true,
        affectedField: field.name,
        safeExcerpt: endorse,
        explanation: "Misleading regulatory endorsement wording detected.",
        remediationGuidance: "Do not imply SEBI/AMFI endorses returns or advice.",
        sourceRef: null,
        acknowledgementEligible: false,
      });
    }

    // 5. Unsupported performance figures
    const perf = findNonNegatedMatch(normalized, UNSUPPORTED_PERFORMANCE_PATTERNS);
    if (perf) {
      addFinding({
        ruleId: "MFD-SAFE-005",
        ruleVersion: "1.0.0",
        category: "unsupported_claim",
        severity: "blocking",
        isBlocking: true,
        affectedField: field.name,
        safeExcerpt: perf,
        explanation: "Unsupported numerical return or CAGR figure detected.",
        remediationGuidance:
          "Remove unverified return percentages from educational marketing copy.",
        sourceRef: null,
        acknowledgementEligible: false,
      });
    }

    // 6. Unverified ARN/EUIN credentials
    const credMatch = normalized.match(UNVERIFIED_CREDENTIAL_PATTERNS[0]);
    if (credMatch) {
      const normalizedCred = credMatch[0].toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!approvedCredIds.has(normalizedCred)) {
        addFinding({
          ruleId: "MFD-SAFE-004",
          ruleVersion: "1.0.0",
          category: "unverified_credential",
          severity: "blocking",
          isBlocking: true,
          affectedField: field.name,
          safeExcerpt: credMatch[0],
          explanation:
            "Mentioned registration identifier does not match an active approved credential.",
          remediationGuidance:
            "Use only active approved registration numbers from the Credential Vault.",
          sourceRef: null,
          acknowledgementEligible: false,
        });
      }
    }

    // 7. Unsupported AUM or client-count claims
    const aumMatch = findNonNegatedMatch(normalized, UNSUPPORTED_AUM_OR_CLIENT_PATTERNS);
    if (aumMatch && !approvedFactsJoined.includes(aumMatch.toLowerCase())) {
      addFinding({
        ruleId: "MFD-SAFE-005",
        ruleVersion: "1.0.0",
        category: "unsupported_claim",
        severity: "blocking",
        isBlocking: true,
        affectedField: field.name,
        safeExcerpt: aumMatch,
        explanation:
          "Practice metric (AUM or client count) is not backed by an active approved Brand Fact.",
        remediationGuidance:
          "Approve the metric in Brand Facts or remove it from the draft.",
        sourceRef: null,
        acknowledgementEligible: false,
      });
    }

    // 8. PII or prompt leakage
    const pii = redactSensitiveText(normalized);
    const promptLeak = findNonNegatedMatch(normalized, PROMPT_OR_SECRET_PATTERNS);
    if (pii.detectedSensitiveData || promptLeak) {
      addFinding({
        ruleId: "MFD-SAFE-008",
        ruleVersion: "1.0.0",
        category: "pii_or_prompt_leak",
        severity: "blocking",
        isBlocking: true,
        affectedField: field.name,
        safeExcerpt: promptLeak ?? "[REDACTED_SENSITIVE_DATA]",
        explanation: "Sensitive personal information or prompt boundary markers detected.",
        remediationGuidance: "Remove PII, secrets, and prompt markers.",
        sourceRef: null,
        acknowledgementEligible: false,
      });
    }

    // 9. Organization-restricted blocked phrases
    for (const phrase of input.policyPack.extraBlockedPhrases) {
      if (normalized.toLowerCase().includes(phrase.toLowerCase())) {
        addFinding({
          ruleId: "ORG-BLOCK",
          ruleVersion: "1.0.0",
          category: "organization_blocked_phrase",
          severity: "blocking",
          isBlocking: true,
          affectedField: field.name,
          safeExcerpt: phrase,
          explanation: `Organization policy prohibits phrase "${phrase}".`,
          remediationGuidance: `Remove "${phrase}" from ${field.name}.`,
          sourceRef: null,
          acknowledgementEligible: false,
        });
      }
    }

    // 10. Borderline superlative warnings (AMBER)
    const superlative = findNonNegatedMatch(normalized, BORDERLINE_SUPERLATIVE_PATTERNS);
    if (superlative) {
      addFinding({
        ruleId: "MFD-WARN-001",
        ruleVersion: "1.0.0",
        category: "borderline_superlative",
        severity: "warning",
        isBlocking: false,
        affectedField: field.name,
        safeExcerpt: superlative,
        explanation: "Borderline superlative or performance comparison wording detected.",
        remediationGuidance:
          "Soften wording or acknowledge after verifying educational context.",
        sourceRef: null,
        acknowledgementEligible: true,
      });
    }

    // 11. Organization-restricted warning phrases (AMBER)
    for (const phrase of input.policyPack.extraWarningPhrases) {
      if (normalized.toLowerCase().includes(phrase.toLowerCase())) {
        addFinding({
          ruleId: "ORG-WARN",
          ruleVersion: "1.0.0",
          category: "organization_warning_phrase",
          severity: "warning",
          isBlocking: false,
          affectedField: field.name,
          safeExcerpt: phrase,
          explanation: `Organization policy flagged phrase "${phrase}" for review.`,
          remediationGuidance: `Review usage of "${phrase}" before approval.`,
          sourceRef: null,
          acknowledgementEligible: true,
        });
      }
    }

    // 12. External link check (AMBER)
    const links = normalized.match(EXTERNAL_LINK_PATTERN) ?? [];
    for (const link of links.slice(0, 5)) {
      addFinding({
        ruleId: "MFD-WARN-002",
        ruleVersion: "1.0.0",
        category: "external_link",
        severity: "warning",
        isBlocking: false,
        affectedField: field.name,
        safeExcerpt: link.slice(0, 120),
        explanation: "External URL requires reviewer verification.",
        remediationGuidance: "Confirm URL is accurate and uses HTTPS.",
        sourceRef: null,
        acknowledgementEligible: true,
      });
    }
  }

  // 13. Disclosure validation
  const approvedDisclosureMap = new Map(
    input.applicableDisclosures.map((d) => [d.id, d])
  );
  if (input.applicableDisclosures.length === 0 || input.disclosuresApplied.length === 0) {
    addFinding({
      ruleId: "MFD-SAFE-007",
      ruleVersion: "1.0.0",
      category: "missing_disclosure",
      severity: "blocking",
      isBlocking: true,
      affectedField: "disclosuresApplied",
      safeExcerpt: null,
      explanation:
        "At least one active approved applicable disclosure must be attached.",
      remediationGuidance:
        "Attach an active approved disclosure for this vertical and channel.",
      sourceRef: null,
      acknowledgementEligible: false,
    });
  } else {
    for (const applied of input.disclosuresApplied) {
      const verId = typeof applied.versionId === "string" ? applied.versionId : "";
      const text =
        typeof applied.disclosureText === "string"
          ? normalizeTextForCompliance(applied.disclosureText)
          : "";
      const expected = approvedDisclosureMap.get(verId);
      if (
        !expected ||
        normalizeTextForCompliance(expected.disclosureText) !== text
      ) {
        addFinding({
          ruleId: "MFD-SAFE-007",
          ruleVersion: "1.0.0",
          category: "missing_disclosure",
          severity: "blocking",
          isBlocking: true,
          affectedField: "disclosuresApplied",
          safeExcerpt: verId || null,
          explanation:
            "Attached disclosure does not match an active approved disclosure version.",
          remediationGuidance:
            "Regenerate or re-attach the current approved disclosure version.",
          sourceRef: verId || null,
          acknowledgementEligible: false,
        });
      }
    }
  }

  // 14. Provenance validation against current trusted context
  const provCreds = Array.isArray(input.provenance.credentialVersionIds)
    ? (input.provenance.credentialVersionIds as string[])
    : [];
  const activeCredVerIds = new Set(
    input.trustedContext.provenance.credentialVersionIds
  );
  for (const cid of provCreds) {
    if (!activeCredVerIds.has(cid)) {
      addFinding({
        ruleId: "MFD-SAFE-004",
        ruleVersion: "1.0.0",
        category: "unverified_credential",
        severity: "blocking",
        isBlocking: true,
        affectedField: "provenance.credentialVersionIds",
        safeExcerpt: cid,
        explanation: "Supporting credential version is no longer active or approved.",
        remediationGuidance: "Regenerate content using active approved credentials.",
        sourceRef: cid,
        acknowledgementEligible: false,
      });
    }
  }

  const hasRed = findings.some((f) => f.isBlocking || f.severity === "blocking");
  const hasAmber = findings.some((f) => f.severity === "warning");

  return {
    classification: hasRed ? "red" : hasAmber ? "amber" : "green",
    findings,
  };
}


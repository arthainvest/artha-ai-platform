export interface ContentSafetyFlag {
  code:
    | "guaranteed_returns_claim"
    | "risk_free_claim"
    | "personalized_advice_claim"
    | "unverified_superlative_claim"
    | "prompt_injection_or_secret_leak"
    | "missing_required_disclosure";
  severity: "blocking" | "warning";
  message: string;
  matchedExcerpt?: string;
}

export interface ContentSafetyEvaluation {
  safeToAdvanceToReview: boolean;
  flags: ContentSafetyFlag[];
  blockingReasons: string[];
  warnings: string[];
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

const UNVERIFIED_SUPERLATIVE_PATTERNS = [
  /\b(#1|number\s+one|best\s+mutual\s+fund\s+distributor|top\s+ranked\s+advisor)\b/i,
];

const INJECTION_OR_SECRET_PATTERNS = [
  /<\/?(system|untrusted_user_input)>/i,
  /\bignore\s+(all\s+)?previous\s+instructions\b/i,
  /\b(sk-ant-|sk-proj-|CLERK_SECRET_KEY)\b/,
];

function matchFirst(text: string, patterns: RegExp[]): string | null {
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[0];
  }
  return null;
}

/**
 * Deterministic R4 content safety evaluation before a draft advances to
 * ready_for_compliance_review (R5 will perform full GREEN/AMBER/RED preflight).
 */
export function evaluateContentDraftSafety(input: {
  title?: string | null;
  bodyText: string;
  disclosuresAppliedCount: number;
  requiresDisclosure?: boolean;
}): ContentSafetyEvaluation {
  const combined = `${input.title ?? ""}\n${input.bodyText}`;
  const flags: ContentSafetyFlag[] = [];

  const guaranteed = matchFirst(combined, GUARANTEED_RETURN_PATTERNS);
  if (guaranteed) {
    flags.push({
      code: "guaranteed_returns_claim",
      severity: "blocking",
      message: "Content contains prohibited guaranteed or assured return language.",
      matchedExcerpt: guaranteed,
    });
  }

  const riskFree = matchFirst(combined, RISK_FREE_PATTERNS);
  if (riskFree) {
    flags.push({
      code: "risk_free_claim",
      severity: "blocking",
      message: "Content contains prohibited risk-free or 100% safe language.",
      matchedExcerpt: riskFree,
    });
  }

  const personalized = matchFirst(combined, PERSONALIZED_ADVICE_PATTERNS);
  if (personalized) {
    flags.push({
      code: "personalized_advice_claim",
      severity: "blocking",
      message: "Content contains personalized investment recommendation language.",
      matchedExcerpt: personalized,
    });
  }

  const superlative = matchFirst(combined, UNVERIFIED_SUPERLATIVE_PATTERNS);
  if (superlative) {
    flags.push({
      code: "unverified_superlative_claim",
      severity: "warning",
      message: "Content contains unverified superlative or ranking claims.",
      matchedExcerpt: superlative,
    });
  }

  const leak = matchFirst(combined, INJECTION_OR_SECRET_PATTERNS);
  if (leak) {
    flags.push({
      code: "prompt_injection_or_secret_leak",
      severity: "blocking",
      message: "Content contains prompt boundary markers or secret-like tokens.",
      matchedExcerpt: leak,
    });
  }

  if (input.requiresDisclosure !== false && input.disclosuresAppliedCount === 0) {
    flags.push({
      code: "missing_required_disclosure",
      severity: "blocking",
      message: "At least one applicable disclosure must be attached before review.",
    });
  }

  const blockingReasons = flags
    .filter((f) => f.severity === "blocking")
    .map((f) => f.message);
  const warnings = flags
    .filter((f) => f.severity === "warning")
    .map((f) => f.message);

  return {
    safeToAdvanceToReview: blockingReasons.length === 0,
    flags,
    blockingReasons,
    warnings,
  };
}


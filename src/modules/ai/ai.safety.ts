import type { AiModelStructuredOutput } from "./ai.schemas";

const PAN_REGEX = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g;
const AADHAAR_REGEX = /\b[2-9][0-9]{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4}\b/g;
const CARD_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;
const SENSITIVE_SECRET_REGEX =
  /\b(otp|upi\s*pin|cvv|atm\s*pin|mpin|password)\b\s*[:=\-]?\s*[a-zA-Z0-9*#@!$%^&]{3,16}/gi;

export interface RedactionResult {
  sanitizedText: string;
  detectedSensitiveData: boolean;
  categories: string[];
}

/**
 * Redacts high-risk financial/identity secrets (PAN, Aadhaar, payment cards,
 * OTPs, UPI PINs, banking passwords) before sending text to an AI provider
 * or persisting AI replies.
 */
export function redactSensitiveText(input: string): RedactionResult {
  const categories = new Set<string>();
  let text = input;

  if (PAN_REGEX.test(text)) {
    categories.add("pan");
    text = text.replace(PAN_REGEX, "[REDACTED_PAN]");
  }
  if (AADHAAR_REGEX.test(text)) {
    categories.add("aadhaar");
    text = text.replace(AADHAAR_REGEX, "[REDACTED_AADHAAR]");
  }
  if (SENSITIVE_SECRET_REGEX.test(text)) {
    categories.add("credential_or_otp");
    text = text.replace(
      SENSITIVE_SECRET_REGEX,
      (_match, label: string) => `${label}: [REDACTED]`
    );
  }
  if (CARD_REGEX.test(text)) {
    categories.add("payment_card");
    text = text.replace(CARD_REGEX, "[REDACTED_CARD]");
  }

  return {
    sanitizedText: text,
    detectedSensitiveData: categories.size > 0,
    categories: Array.from(categories),
  };
}

export interface EscalationDecision {
  shouldEscalate: boolean;
  reason: string | null;
}

/**
 * Evaluates deterministic safety and confidence rules to decide whether a
 * conversation must be escalated to a human advisor.
 */
export function evaluateEscalationPolicy(
  output: AiModelStructuredOutput,
  confidenceThreshold: number,
  sensitiveInputDetected: boolean
): EscalationDecision {
  if (sensitiveInputDetected) {
    return {
      shouldEscalate: true,
      reason:
        "Customer shared sensitive identity or banking credentials requiring secure human handling",
    };
  }

  if (output.escalation.shouldEscalate) {
    return {
      shouldEscalate: true,
      reason:
        output.escalation.reason ??
        "AI flagged conversation for human advisor review",
    };
  }

  if (output.intent.requiresHuman) {
    return {
      shouldEscalate: true,
      reason: `Intent "${output.intent.intent}" requires human advisor assistance`,
    };
  }

  if (
    output.intent.intent === "human_agent_request" ||
    output.intent.intent === "complaint"
  ) {
    return {
      shouldEscalate: true,
      reason: `Customer intent "${output.intent.intent}" escalated to human advisor`,
    };
  }

  if (output.intent.confidence < confidenceThreshold) {
    return {
      shouldEscalate: true,
      reason: `AI confidence (${output.intent.confidence.toFixed(2)}) below threshold (${confidenceThreshold.toFixed(2)})`,
    };
  }

  const hasHandoffTool = output.proposedTools.some(
    (t) => t.tool === "request_human_handoff"
  );
  if (hasHandoffTool) {
    return {
      shouldEscalate: true,
      reason: "AI requested human handoff tool",
    };
  }

  return { shouldEscalate: false, reason: null };
}


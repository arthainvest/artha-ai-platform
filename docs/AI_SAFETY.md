# Artha AI — AI Financial Safety & Escalation (`src/modules/ai/ai.safety.ts`)

## Financial-Services Guardrails

The versioned prompt (`PROMPT_TEMPLATE_VERSION = "b5-v1.0.0"`) enforces:

- No guaranteed investment returns or performance predictions.
- No invented product terms, fees, interest rates, eligibility criteria, or insurance coverage.
- No personalized securities/portfolio recommendations or insurance suitability decisions.
- No claiming to be a licensed financial advisor.
- Explicit acknowledgment when verified product documentation is unavailable (until Phase B6 RAG).
- Prohibition on requesting or echoing OTPs, UPI PINs, banking passwords, CVVs, payment cards, PAN, Aadhaar, or bank account numbers.

## Sensitive Data Redaction & Escalation

- `redactSensitiveText()` detects and redacts PAN, Aadhaar, OTP/UPI PIN/password patterns, and payment card numbers before provider calls and before persisting AI replies.
- `evaluateEscalationPolicy()` triggers B4 human handoff when:
  - Sensitive credentials/identity numbers were detected
  - `escalation.shouldEscalate === true` or `intent.requiresHuman === true`
  - `intent.intent` is `human_agent_request` or `complaint`
  - `intent.confidence < AI_CONFIDENCE_THRESHOLD` (default `0.65`)
  - `request_human_handoff` tool is proposed


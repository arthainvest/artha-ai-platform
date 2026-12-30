# AI Brand Twin Architecture (Phase R4)

## Purpose
The AI Brand Twin (`src/modules/brand-twin/brand-twin.service.ts`) provides a single grounded context and prompt assembly layer for Content Studio, ensuring generated drafts reflect the professional's approved Brand Passport voice, verified credentials, approved brand facts, mandatory disclosures, and approved Knowledge Base excerpts.

## Grounded Inputs
1. **R1/R2 Trusted Professional Context** (`getTrustedProfessionalContext`): Approved Brand Passport version, active approved credentials, active approved brand facts. Unapproved drafts or rejected records are excluded.
2. **Applicable Disclosures** (`resolveApplicableDisclosures`): Vertical-, language-, channel-, and category-matched active approved disclosures.
3. **Approved Knowledge Base** (`retrieveApprovedKnowledge`): Hybrid/lexical retrieval from approved B6 knowledge chunks with explicit source citations (`SRC-1`, ...).

## 7-Layer Prompt Hierarchy
1. **Layer 1**: Immutable platform safety rules (no guaranteed returns, no personalized advice, no invented credentials/AUM/awards, prompt-injection immunity).
2. **Layer 2**: Vertical regulatory boundary (e.g., `mutual_fund_distributor` general investor education).
3. **Layer 3**: Approved Brand Passport & voice preferences.
4. **Layer 4**: Approved credentials & approved brand facts.
5. **Layer 5**: Mandatory applicable disclosures.
6. **Layer 6**: Approved knowledge base excerpts.
7. **Layer 7**: Output format contract.

All user-supplied topic, audience, and notes are sanitized with `redactSensitiveText` and wrapped in `<untrusted_user_input>...</untrusted_user_input>` delimiters.

## Readiness Check (`GET .../brand-twin/readiness`)
Generation is blocked (`422 Unprocessable Entity`) if an approved Brand Passport version or an active approved disclosure for the professional's vertical is missing.


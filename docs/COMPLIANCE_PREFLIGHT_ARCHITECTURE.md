# Compliance Preflight & Human Approval Architecture (Phase R0)

## Three-Outcome Model
1. **GREEN:** Passed deterministic & heuristic checks; **eligible for human review** (never implies automatic legal compliance).
2. **AMBER:** Warnings detected (e.g., borderline wording, optional disclosure recommended); requires explicit human reviewer acknowledgment or edit.
3. **RED:** Blocked from publication (e.g., guaranteed-return language, missing mandatory disclosure, unapproved/revoked credential reference, personalized portfolio advice, unapproved CTA).

## Deterministic + AI-Assisted Pipeline
- **Deterministic Rules (Non-Overridable):** Regex/AST checks for prohibited return guarantees, required disclosure presence, credential ID exact match against Credential Vault, and approved CTA match. Model output can never override a `RED` deterministic finding.
- **Optional AI Risk Classifier:** Flags nuanced financial-advice tone or unverified claims as `AMBER` for human review.

## Version-Bound Approval & Invalidation
- Every `content_approvals` record binds to `(content_id, content_version_id)`.
- Any edit creates a new `content_version_id` and invalidates prior approval.
- When a `credential` is revoked/expired or a `disclosure` changes, affected pending/published content is flagged `review_required`.


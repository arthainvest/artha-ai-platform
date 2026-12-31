# Human Review, Version-Bound Approval & Publication Authorization (Phase R5)

## Exact-Version Binding & Anti-Self-Approval
- Review requests (`content_review_requests`) bind to `(content_version_id, content_hash, preflight_run_id, target_channel)`.
- **Self-Approval Prohibited**: `decideContentReview` (`src/modules/compliance/review.service.ts`) blocks both `submittedBy === reviewer` and `version.createdBy === reviewer`, even for organization owners.
- Editing or regenerating content creates a new `content_versions` row that never inherits prior approvals.

## Publication Authorization & Dependency Invalidation
- `authorizeContentPublication` (`src/modules/compliance/publication.service.ts`) requires an `approved` review decision on the exact `contentVersionId`, matching `channel`, and active `dependencyFingerprint`.
- `assertContentPublicationEligible` revalidates live `TrustedProfessionalContext` at point of use (R3 `publishTrustPage` and R4 `exportMode=authorized_publication`), automatically marking stale authorizations `invalidated` if credentials expire/revoke or disclosures are withdrawn.


# Content Studio & Versioning (Phase R4)

## Data Model (`src/db/schema/content.ts`)
- `content_templates`: Platform (`organization_id IS NULL`) and organization-scoped prompt templates with strict `allowed_variables` allowlists.
- `content_projects`: Professional-owned content workspace (`draft`, `generating`, `ready_for_compliance_review`, `archived`) with optimistic `revision` locking.
- `content_generation_runs`: Durable execution tracking (`running`, `succeeded`, `failed`, `timed_out`) with `lease_expires_at`, token usage, and org concurrency cap (`CONTENT_MAX_CONCURRENT_RUNS_PER_ORG`).
- `content_versions`: Immutable version history (`manual_edit`, `ai_generated`, `ai_regenerated`) with `parent_version_id`, `disclosures_applied`, `citations`, `provenance_snapshot`, `safety_flags`, and `content_hash`.

## Key Workflows (`src/modules/content/content.service.ts`)
- **Non-Transactional Provider Calls**: `generateContentWithBrandTwin` acquires a `content_generation_runs` lease in a short DB transaction, executes `buildBrandTwinContext` + `AiProvider.generateResponse` outside any DB transaction, and persists the immutable `content_versions` row in a short completion transaction. Failures restore the project from `generating` back to `draft`.
- **Deterministic Draft Safety (`content.safety.ts`)**: `evaluateContentDraftSafety` flags guaranteed/risk-free returns, personalized investment advice, unverified superlatives, prompt-boundary leaks, and missing disclosures. Clean drafts advance to `ready_for_compliance_review` (awaiting R5 Compliance Preflight and R6 Human Approval).
- **Templates (`src/modules/content-templates/template.registry.ts`)**: Ships 6 platform MFD templates (`mfd-sip-education-linkedin`, `mfd-elss-tax-awareness`, `mfd-volatility-reassurance-whatsapp`, `mfd-trust-intro-bio`, `mfd-festival-greeting`, `mfd-goal-newsletter`) plus org-scoped template creation.
- **Export**: Supports `markdown`, `text`, and `json` with `disclosures_applied` appended.


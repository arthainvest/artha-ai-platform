# AI Brand Twin Architecture (Phase R0)

## Reuse of Existing B5/B6 AI Runtime
AI Brand Twin extends the existing `src/modules/ai/` runtime (Anthropic provider, `ai_execution_runs` lease fencing, `ai.safety.ts` redaction, and `knowledge` hybrid RAG) rather than creating a second AI engine.

## `BrandContextBuilder`
Replaces generic chatbot context with a structured, provenance-tracked brand context assembled exclusively from **approved** records:
- Approved `BrandPassportVersion` (bio, services, tone, target audience, preferred language, approved CTAs)
- Approved `Credentials` (only `internally_approved` or `independently_verified`, never `self_reported`, `rejected`, `expired`, or `revoked`)
- Active `DisclosureVersions`
- `ApprovedBrandFacts`
- Approved RAG knowledge chunks (`knowledge_documents` with `approvalStatus = 'approved'`)

## Strict Anti-Hallucination & Provenance
- The AI must never invent ARN/EUIN numbers, registrations, awards, testimonials, performance figures, or guaranteed returns.
- Every generated `content_versions` record persists provenance: `brandPassportVersionId`, `credentialIds`, `disclosureVersionIds`, `knowledgeDocumentIds`, `promptTemplateVersion`, `modelName`, and provider token usage.
- Generated output is always saved as `draft` and cannot be published without passing Compliance Preflight and human approval.


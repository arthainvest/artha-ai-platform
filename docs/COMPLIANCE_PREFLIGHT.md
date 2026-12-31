# Compliance Preflight & Policy Registry (Phase R5)

## Overview
Phase R5 implements deterministic financial-content safety preflight (`src/modules/compliance/rule-engine.ts`, `preflight.service.ts`) and a versioned policy registry (`policy.registry.ts`).

## Three Classifications
- **GREEN**: No unresolved blocking or warning findings, required disclosures attached, trusted dependencies active. Eligible for human review (never automatic approval).
- **AMBER**: No RED findings; warnings detected (borderline superlatives, external URLs, org warning phrases). Requires explicit `compliance:acknowledge_warning` with reason before approval.
- **RED**: Mandatory rule failure (guaranteed/risk-free returns, personalized advice, unverified ARN/EUIN, unsupported CAGR/AUM, missing/mismatched disclosures, PII/prompt leakage, revoked source provenance). Cannot be overridden.
- **Technical Failure States**: `failed`, `unavailable`, `stale` — fail safely and block submission/approval.

## Regulatory Policy Boundary
Platform rules (`COMPLIANCE_POLICY_PACK_VERSION=2026.1-conservative-mfd`) are internal conservative safety defaults (`regulatoryValidationStatus: "pending_client_legal_validation"`). Organization restrictions can only tighten rules, never weaken mandatory RED safeguards.


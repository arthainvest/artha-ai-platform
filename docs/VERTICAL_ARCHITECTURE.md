# Vertical Module Architecture (Phase R0)

## Shared Core + Typed Vertical Registry
Instead of building separate products or per-vertical database schemas, a typed `VerticalRegistry` (`src/modules/verticals/vertical.registry.ts` in R1) parameterizes vertical-specific rules over the shared Brand Passport core.

## Vertical Definition Contract
Each registered vertical defines:
- `verticalKey` (`mfd` in V1; `insurance`, `wealth`, `financial_planner`, `ca`, `loan_dsa` reserved for future phases)
- `requiredProfileFields` & `optionalProfileFields`
- `supportedCredentialTypes` (e.g., `amfi_arn`, `euin` for MFD)
- `requiredDisclosureTemplates`
- `approvedContentCategories`
- `complianceRuleSetKey`
- `onboardingChecklist`

## Governance Rule
Regulatory rules and mandatory disclosure wordings must be confirmed by qualified compliance reviewers before production use; the engineering registry enforces structure and deterministic checks without inventing legal advice.


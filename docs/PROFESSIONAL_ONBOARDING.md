# Professional Onboarding Workflow (Phase R1)

Onboarding completion (`evaluateBrandOnboarding`) is **derived** from vertical-required fields (`VerticalRegistry.requiredOnboardingFields`) and Brand Passport approval state:
- `not_started` -> `in_progress` -> `ready_for_review` -> `completed`.
- Clients cannot arbitrarily set completion percentages.
- Completion reports separate readiness flags (`brandingFieldsComplete`, `credentialVerificationPending: true`, `websitePublished: false`, `complianceCertified: false`) so branding completion never implies credential verification or legal compliance.


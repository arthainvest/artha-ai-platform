/**
 * Deterministic synthetic development fixtures for frontend integration and
 * local testing without external credentials. All data is strictly fictional.
 */
export const R10_SYNTHETIC_FIXTURES = {
  organization: {
    id: "00000000-0000-4000-8000-000000000101",
    name: "Mehta FinServe Advisory (Synthetic)",
    slug: "mehta-finserve-synthetic",
    status: "active" as const,
  },
  professional: {
    id: "00000000-0000-4000-8000-000000000102",
    displayName: "Asha Mehta",
    vertical: "mfd" as const,
    status: "active" as const,
  },
  credential: {
    credentialType: "amfi_arn",
    credentialIdentifier: "ARN-000000-SYNTH",
    issuingAuthority: "AMFI (Synthetic Fixture)",
    verificationLabel: "Internally Approved (Not Independently Verified)",
  },
  disclosure: {
    title: "Mutual Fund Risk Disclosure (Synthetic)",
    disclosureText:
      "Mutual Fund investments are subject to market risks, read all scheme related documents carefully.",
    language: "en",
  },
  trustPage: {
    slug: "asha-mehta-synthetic",
    publicId: "id_synth_asha_mehta",
    pageTitle: "Asha Mehta — Mutual Fund Distributor",
    headline: "Disciplined Goal-Based SIP Education for Salaried Families",
    enabledSections: [
      "hero",
      "about",
      "credentials",
      "disclosures",
      "whatsapp_cta",
      "enquiry_cta",
      "appointment_cta",
    ],
  },
  contentSample: {
    title: "Understanding Rupee-Cost Averaging in SIPs",
    contentType: "linkedin_post",
    classification: "green" as const,
    status: "ready_for_compliance_review" as const,
  },
  appointmentType: {
    slug: "sip-intro-call",
    name: "30-Minute SIP Goal Discovery Call",
    durationMinutes: 30,
    mode: "phone_call" as const,
    timezone: "Asia/Kolkata",
  },
} as const;


import { R10_SYNTHETIC_FIXTURES } from "@/db/fixtures/r10-synthetic-fixtures";
import type { ClientAccessContext } from "@/lib/auth/client-permissions";
import type { DomainStatus, ComplianceStatusKey, CredentialVerificationStatus } from "@/components/shared/status-badge";

/**
 * Explicit development-only fixture guard.
 * Never returns synthetic data in production builds or runtime.
 */
export function isDevPreviewEnabled(): boolean {
  return process.env.NODE_ENV === "development";
}

export function assertDevPreviewEnabled(): void {
  if (!isDevPreviewEnabled()) {
    throw new Error(
      "Development preview fixtures are strictly unavailable outside development mode."
    );
  }
}

export interface SyntheticContentRow {
  id: string;
  title: string;
  contentType: string;
  complianceStatus: ComplianceStatusKey;
  workflowStatus: DomainStatus;
  updatedLabel: string;
}

export interface DevPreviewData {
  organization: typeof R10_SYNTHETIC_FIXTURES.organization;
  professional: typeof R10_SYNTHETIC_FIXTURES.professional;
  credential: typeof R10_SYNTHETIC_FIXTURES.credential & {
    verificationStatus: CredentialVerificationStatus;
  };
  disclosure: typeof R10_SYNTHETIC_FIXTURES.disclosure;
  trustPage: typeof R10_SYNTHETIC_FIXTURES.trustPage;
  appointmentType: typeof R10_SYNTHETIC_FIXTURES.appointmentType;
  accessContext: ClientAccessContext;
  userDisplayName: string;
  userRoleLabel: string;
  syntheticContentRows: readonly SyntheticContentRow[];
}

export function getDevPreviewData(): DevPreviewData {
  assertDevPreviewEnabled();

  return {
    organization: R10_SYNTHETIC_FIXTURES.organization,
    professional: R10_SYNTHETIC_FIXTURES.professional,
    credential: {
      ...R10_SYNTHETIC_FIXTURES.credential,
      verificationStatus: "internally_approved",
    },
    disclosure: R10_SYNTHETIC_FIXTURES.disclosure,
    trustPage: R10_SYNTHETIC_FIXTURES.trustPage,
    appointmentType: R10_SYNTHETIC_FIXTURES.appointmentType,
    accessContext: {
      role: "owner",
      hasProfessionalProfile: true,
      platformRole: "platform_admin",
    },
    userDisplayName: "Asha Mehta (Synthetic)",
    userRoleLabel: "Owner · MFD",
    syntheticContentRows: [
      {
        id: "synth-c1",
        title: R10_SYNTHETIC_FIXTURES.contentSample.title,
        contentType: "LinkedIn Post",
        complianceStatus: "green",
        workflowStatus: "approved",
        updatedLabel: "Synthetic · v2",
      },
      {
        id: "synth-c2",
        title: "ELSS Tax-Saving Basics for Salaried Investors",
        contentType: "Educational Article",
        complianceStatus: "amber",
        workflowStatus: "under_review",
        updatedLabel: "Synthetic · v1",
      },
      {
        id: "synth-c3",
        title: "Why Market Timing Rarely Works in Goal Planning",
        contentType: "Investor Awareness Post",
        complianceStatus: "red",
        workflowStatus: "changes_requested",
        updatedLabel: "Synthetic · v1",
      },
    ],
  };
}


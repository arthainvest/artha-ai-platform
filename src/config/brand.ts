/**
 * Centralized provisional brand configuration.
 *
 * The final public-facing application name and logo have not been finalized
 * by ArthaInvest Capital. All UI layouts, metadata, and components MUST
 * consume this configuration instead of hardcoding brand names or marks.
 *
 * Never place secrets or server-only credentials in this file.
 */

export interface BrandConfig {
  readonly internalName: string;
  readonly displayName: string;
  readonly shortName: string;
  readonly isProvisional: boolean;
  readonly provisionalNotice: string;
  readonly tagline: string;
  readonly description: string;
  readonly company: {
    readonly legalName: string;
    readonly shortName: string;
  };
  readonly logo: {
    readonly alt: string;
    readonly markLabel: string;
  };
  readonly favicon: {
    readonly path: string;
  };
  readonly support: {
    readonly email: string;
    readonly helpLabel: string;
  };
  readonly publicWebsite: {
    readonly label: string;
    readonly trustPagePrefix: string;
  };
}

export const BRAND_CONFIG: BrandConfig = {
  internalName: "Artha AI",
  displayName: "Artha AI",
  shortName: "Artha",
  isProvisional: true,
  provisionalNotice: "Provisional internal branding — final public name pending.",
  tagline: "Digital branding, trust, and growth for financial professionals",
  description:
    "Multi-tenant digital branding, Brand Passport, compliance-aware content, and client growth platform for financial professionals.",
  company: {
    legalName: "ArthaInvest Capital",
    shortName: "ArthaInvest",
  },
  logo: {
    alt: "Artha AI provisional mark",
    markLabel: "Artha AI",
  },
  favicon: {
    path: "/favicon.ico",
  },
  support: {
    email: "support@arthainvest.example",
    helpLabel: "Support & Documentation",
  },
  publicWebsite: {
    label: "Digital Trust Page",
    trustPagePrefix: "/p",
  },
} as const;


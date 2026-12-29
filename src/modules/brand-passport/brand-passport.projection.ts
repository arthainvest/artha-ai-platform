import type { ProfessionalRecord } from "@/modules/professionals/professional.repository";
import type { BrandPassportVersionRecord } from "./brand-passport.repository";
import type {
  BrandPreferences,
  BrandProfileData,
  CommunicationPreferences,
} from "./brand-passport.schemas";

export interface PublicBrandProjection {
  professionalId: string;
  vertical: ProfessionalRecord["vertical"];
  displayName: string;
  businessName: string | null;
  professionalTitle: string | null;
  biography: string | null;
  yearsOfExperience: number | null;
  location: string | null;
  serviceAreas: string[];
  services: string[];
  targetCustomers: string[];
  specializations: string[];
  valueProposition: string | null;
  publicContact: {
    businessEmail: string | null;
    businessPhone: string | null;
    whatsappBusinessNumber: string | null;
    websiteUrl: string | null;
    socialLinks: BrandProfileData["socialLinks"] | null;
  };
  brandPreferences: BrandPreferences;
  communicationPreferences: {
    primaryLanguage: string | null;
    additionalLanguages: string[];
    communicationTone: CommunicationPreferences["communicationTone"] | null;
    approvedCtas: string[];
  };
}

/**
 * Explicit public field allowlist projection. Never exposes internal user IDs,
 * review notes, audit metadata, or unapproved draft fields.
 */
export function toPublicBrandProjection(
  professional: ProfessionalRecord,
  approvedVersion: BrandPassportVersionRecord
): PublicBrandProjection {
  const profile = (approvedVersion.profileData ?? {}) as BrandProfileData;
  const brand = (approvedVersion.brandPreferences ?? {}) as BrandPreferences;
  const comm = (approvedVersion.communicationPreferences ??
    {}) as CommunicationPreferences;

  return {
    professionalId: professional.id,
    vertical: professional.vertical,
    displayName: profile.displayName ?? professional.displayName,
    businessName: profile.businessName ?? null,
    professionalTitle:
      profile.professionalTitle ?? professional.professionalTitle ?? null,
    biography: profile.biography ?? null,
    yearsOfExperience: profile.yearsOfExperience ?? null,
    location: profile.location ?? null,
    serviceAreas: profile.serviceAreas ?? [],
    services: profile.services ?? [],
    targetCustomers: profile.targetCustomers ?? [],
    specializations: profile.specializations ?? [],
    valueProposition: profile.valueProposition ?? null,
    publicContact: {
      businessEmail: profile.businessEmail ?? null,
      businessPhone: profile.businessPhone ?? null,
      whatsappBusinessNumber: profile.whatsappBusinessNumber ?? null,
      websiteUrl: profile.websiteUrl ?? null,
      socialLinks: profile.socialLinks ?? null,
    },
    brandPreferences: brand,
    communicationPreferences: {
      primaryLanguage: comm.primaryLanguage ?? null,
      additionalLanguages: comm.additionalLanguages ?? [],
      communicationTone: comm.communicationTone ?? null,
      approvedCtas: comm.approvedCtas ?? [],
    },
  };
}


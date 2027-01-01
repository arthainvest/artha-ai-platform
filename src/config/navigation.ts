import type { PlatformRole } from "@/lib/api/auth-contracts";
import {
  hasClientPermission,
  hasPlatformRole,
  isFeatureEntitledClient,
  type ClientAccessContext,
  type FeatureEntitlementKey,
} from "@/lib/auth/client-permissions";
import type { Permission } from "@/modules/authorization/permissions";

export type NavIconKey =
  | "overview"
  | "brand_passport"
  | "website"
  | "content_studio"
  | "compliance"
  | "leads"
  | "conversations"
  | "appointments"
  | "tasks"
  | "analytics"
  | "campaigns"
  | "reports"
  | "automation"
  | "notifications"
  | "settings"
  | "help"
  | "organizations"
  | "professionals"
  | "credential_reviews"
  | "content_reviews"
  | "policies"
  | "entitlements"
  | "operations"
  | "audit";

export interface WorkspaceNavItem {
  id: string;
  label: string;
  href: string;
  icon: NavIconKey;
  group: "WORKSPACE" | "BUSINESS" | "GROWTH" | "PREFERENCES";
  requiredPermission?: Permission;
  requiredEntitlement?: FeatureEntitlementKey;
  /** False for modules scheduled in F1–F10 so broken links are never exposed. */
  implemented: boolean;
  plannedPhase?: string;
}

export interface PlatformNavItem {
  id: string;
  label: string;
  href: string;
  icon: NavIconKey;
  group: "GOVERNANCE" | "REVIEWS" | "CONFIGURATION" | "OPERATIONS";
  allowedRoles: readonly PlatformRole[];
  implemented: boolean;
  plannedPhase?: string;
}

export const WORKSPACE_NAVIGATION: readonly WorkspaceNavItem[] = [
  // WORKSPACE
  {
    id: "overview",
    label: "Overview",
    href: "/workspace",
    icon: "overview",
    group: "WORKSPACE",
    requiredPermission: "organization:read",
    implemented: false,
    plannedPhase: "F2",
  },
  {
    id: "brand-passport",
    label: "Brand Passport",
    href: "/workspace/brand-passport",
    icon: "brand_passport",
    group: "WORKSPACE",
    requiredPermission: "brand_passport:read",
    requiredEntitlement: "brand_passport",
    implemented: false,
    plannedPhase: "F2",
  },
  {
    id: "my-website",
    label: "My Website",
    href: "/workspace/trust-page",
    icon: "website",
    group: "WORKSPACE",
    requiredPermission: "trust_pages:read",
    requiredEntitlement: "trust_page_publishing",
    implemented: false,
    plannedPhase: "F3",
  },
  {
    id: "content-studio",
    label: "Content Studio",
    href: "/workspace/content-studio",
    icon: "content_studio",
    group: "WORKSPACE",
    requiredPermission: "content:read",
    requiredEntitlement: "content_studio",
    implemented: false,
    plannedPhase: "F4",
  },
  {
    id: "compliance",
    label: "Compliance",
    href: "/workspace/compliance",
    icon: "compliance",
    group: "WORKSPACE",
    requiredPermission: "compliance:read",
    requiredEntitlement: "compliance_review",
    implemented: false,
    plannedPhase: "F5",
  },

  // BUSINESS
  {
    id: "leads-contacts",
    label: "Leads and Contacts",
    href: "/workspace/leads",
    icon: "leads",
    group: "BUSINESS",
    requiredPermission: "leads:read",
    implemented: false,
    plannedPhase: "F6",
  },
  {
    id: "conversations",
    label: "Conversations",
    href: "/workspace/conversations",
    icon: "conversations",
    group: "BUSINESS",
    requiredPermission: "conversations:read",
    implemented: false,
    plannedPhase: "F6",
  },
  {
    id: "appointments",
    label: "Appointments",
    href: "/workspace/appointments",
    icon: "appointments",
    group: "BUSINESS",
    requiredPermission: "appointments:read",
    requiredEntitlement: "appointment_booking",
    implemented: false,
    plannedPhase: "F7",
  },
  {
    id: "follow-up-tasks",
    label: "Follow-up Tasks",
    href: "/workspace/tasks",
    icon: "tasks",
    group: "BUSINESS",
    requiredPermission: "tasks:read",
    implemented: false,
    plannedPhase: "F6",
  },

  // GROWTH
  {
    id: "analytics",
    label: "Analytics",
    href: "/workspace/analytics",
    icon: "analytics",
    group: "GROWTH",
    requiredPermission: "analytics:read",
    requiredEntitlement: "growth_analytics",
    implemented: false,
    plannedPhase: "F8",
  },
  {
    id: "campaigns",
    label: "Campaigns",
    href: "/workspace/campaigns",
    icon: "campaigns",
    group: "GROWTH",
    requiredPermission: "campaigns:read",
    requiredEntitlement: "growth_analytics",
    implemented: false,
    plannedPhase: "F8",
  },
  {
    id: "monthly-reports",
    label: "Monthly Reports",
    href: "/workspace/reports",
    icon: "reports",
    group: "GROWTH",
    requiredPermission: "growth_reports:read",
    requiredEntitlement: "monthly_reports",
    implemented: false,
    plannedPhase: "F8",
  },
  {
    id: "automation",
    label: "Automation",
    href: "/workspace/automation",
    icon: "automation",
    group: "GROWTH",
    requiredPermission: "automations:read",
    requiredEntitlement: "automation_templates",
    implemented: false,
    plannedPhase: "F9",
  },

  // PREFERENCES
  {
    id: "notifications",
    label: "Notifications",
    href: "/workspace/notifications",
    icon: "notifications",
    group: "PREFERENCES",
    requiredPermission: "notifications:read",
    implemented: false,
    plannedPhase: "F9",
  },
  {
    id: "settings",
    label: "Settings",
    href: "/workspace/settings",
    icon: "settings",
    group: "PREFERENCES",
    requiredPermission: "organization:read",
    implemented: false,
    plannedPhase: "F1",
  },
  {
    id: "help",
    label: "Help",
    href: "/workspace/help",
    icon: "help",
    group: "PREFERENCES",
    implemented: false,
    plannedPhase: "F11",
  },
] as const;

export const PLATFORM_NAVIGATION: readonly PlatformNavItem[] = [
  {
    id: "platform-overview",
    label: "Overview",
    href: "/platform",
    icon: "overview",
    group: "GOVERNANCE",
    allowedRoles: ["platform_admin", "platform_reviewer"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-organizations",
    label: "Organizations",
    href: "/platform/organizations",
    icon: "organizations",
    group: "GOVERNANCE",
    allowedRoles: ["platform_admin"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-professionals",
    label: "Professionals",
    href: "/platform/professionals",
    icon: "professionals",
    group: "GOVERNANCE",
    allowedRoles: ["platform_admin"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-credential-reviews",
    label: "Credential Reviews",
    href: "/platform/credential-reviews",
    icon: "credential_reviews",
    group: "REVIEWS",
    allowedRoles: ["platform_admin", "platform_reviewer"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-content-reviews",
    label: "Content Reviews",
    href: "/platform/content-reviews",
    icon: "content_reviews",
    group: "REVIEWS",
    allowedRoles: ["platform_admin", "platform_reviewer"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-policies",
    label: "Policies",
    href: "/platform/policies",
    icon: "policies",
    group: "CONFIGURATION",
    allowedRoles: ["platform_admin"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-entitlements",
    label: "Feature Entitlements",
    href: "/platform/entitlements",
    icon: "entitlements",
    group: "CONFIGURATION",
    allowedRoles: ["platform_admin"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-automation-templates",
    label: "Automation Templates",
    href: "/platform/automation-templates",
    icon: "automation",
    group: "CONFIGURATION",
    allowedRoles: ["platform_admin"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-operations",
    label: "Operations",
    href: "/platform/operations",
    icon: "operations",
    group: "OPERATIONS",
    allowedRoles: ["platform_admin"],
    implemented: false,
    plannedPhase: "F10",
  },
  {
    id: "platform-audit",
    label: "Audit History",
    href: "/platform/audit",
    icon: "audit",
    group: "OPERATIONS",
    allowedRoles: ["platform_admin"],
    implemented: false,
    plannedPhase: "F10",
  },
] as const;

export function filterWorkspaceNavigation(
  ctx: ClientAccessContext
): WorkspaceNavItem[] {
  return WORKSPACE_NAVIGATION.filter((item) => {
    if (
      item.requiredPermission &&
      !hasClientPermission(ctx.role, item.requiredPermission)
    ) {
      return false;
    }
    if (
      item.requiredEntitlement &&
      !isFeatureEntitledClient(ctx.entitlements, item.requiredEntitlement)
    ) {
      return false;
    }
    return true;
  });
}

export function filterPlatformNavigation(
  platformRole: PlatformRole | null | undefined
): PlatformNavItem[] {
  if (!platformRole) return [];
  return PLATFORM_NAVIGATION.filter((item) =>
    hasPlatformRole(platformRole, item.allowedRoles)
  );
}

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/workspace" || href === "/platform" || href === "/dev/ui") {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}


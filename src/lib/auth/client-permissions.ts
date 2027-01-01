import type { MembershipRole, PlatformRole } from "@/lib/api/auth-contracts";
import type { Permission } from "@/modules/authorization/permissions";

/**
 * Presentation-only permission & entitlement helpers.
 *
 * SECURITY BOUNDARY NOTICE:
 * These helpers control UI visibility only. They are NOT a security boundary.
 * Every protected operation MUST be authorized server-side by backend RBAC,
 * organization membership, professional ownership, and PostgreSQL RLS.
 * Never infer admin access from email, display name, or client-side flags.
 */

export type FeatureEntitlementKey =
  | "brand_passport"
  | "credential_vault"
  | "trust_page_publishing"
  | "ai_brand_twin"
  | "content_studio"
  | "compliance_review"
  | "public_enquiries"
  | "appointment_booking"
  | "growth_analytics"
  | "monthly_reports"
  | "automation_templates";

export interface ClientAccessContext {
  role: MembershipRole | null;
  entitlements?: Partial<Record<FeatureEntitlementKey, boolean>>;
  hasProfessionalProfile?: boolean;
  platformRole?: PlatformRole | null;
}

const VIEWER_PERMISSIONS: readonly Permission[] = [
  "organization:read",
  "contacts:read",
  "leads:read",
  "conversations:read",
  "ai_agents:read",
  "knowledge:read",
  "tasks:read",
  "notifications:read",
  "notifications:manage_own",
  "consent:read",
  "professionals:read",
  "brand_passport:read",
  "credentials:read",
  "disclosures:read",
  "brand_facts:read",
  "brand_assets:read",
  "testimonials:read",
  "trust_pages:read",
  "brand_twin:read",
  "content:read",
  "content_templates:read",
  "compliance:read",
  "compliance_policies:read",
  "enquiries:read",
  "appointments:read",
  "availability:read",
  "analytics:read",
  "campaigns:read",
  "growth_reports:read",
];

const AGENT_EXTRA_PERMISSIONS: readonly Permission[] = [
  "contacts:create",
  "contacts:update",
  "leads:create",
  "leads:update",
  "conversations:manage",
  "tasks:create",
  "tasks:update",
  "tasks:complete",
  "tasks:cancel",
  "consent:manage",
  "brand_passport:create",
  "brand_passport:update",
  "brand_passport:submit",
  "brand_passport:read_history",
  "credentials:create",
  "credentials:update",
  "credentials:submit",
  "disclosures:manage",
  "brand_facts:manage",
  "brand_assets:manage",
  "testimonials:manage",
  "trust_pages:create",
  "trust_pages:update",
  "trust_pages:preview",
  "trust_pages:read_history",
  "content:create",
  "content:update",
  "content:generate",
  "content:regenerate",
  "content:read_history",
  "content:export",
  "compliance:evaluate",
  "compliance:submit_review",
  "compliance:read_history",
  "enquiries:manage",
  "appointments:create",
  "appointments:update",
  "appointments:cancel",
  "appointments:reschedule",
  "appointments:complete",
  "availability:manage",
  "campaigns:create",
  "campaigns:update",
  "growth_reports:generate",
  "growth_reports:export",
];

const MANAGER_EXTRA_PERMISSIONS: readonly Permission[] = [
  "organization:members:read",
  "users:read",
  "conversations:assign",
  "knowledge:manage",
  "knowledge:approve",
  "automations:read",
  "automations:execute",
  "tasks:assign",
  "communications:read",
  "professionals:create",
  "professionals:update",
  "brand_passport:review",
  "brand_passport:approve",
  "credentials:review",
  "credentials:revoke",
  "credentials:read_evidence",
  "disclosures:review",
  "brand_facts:review",
  "brand_assets:review",
  "testimonials:review",
  "trust_pages:publish",
  "trust_pages:unpublish",
  "brand_twin:configure",
  "content:archive",
  "content_templates:manage",
  "compliance:review",
  "compliance:acknowledge_warning",
  "compliance:approve",
  "compliance:reject",
  "content:authorize_publication",
  "leads:assign",
  "leads:archive",
  "appointment_types:manage",
  "analytics:read_organization",
  "campaigns:archive",
];

const ADMIN_EXTRA_PERMISSIONS: readonly Permission[] = [
  "organization:update",
  "organization:members:manage",
  "contacts:delete",
  "leads:delete",
  "ai_agents:manage",
  "automations:manage",
  "communications:manage",
  "professionals:archive",
  "trust_pages:archive",
  "compliance:revoke_approval",
  "compliance_policies:manage",
  "audit_logs:read",
];

const OWNER_EXTRA_PERMISSIONS: readonly Permission[] = [
  "organization:delete",
  "users:manage",
];

const CLIENT_ROLE_PERMISSION_MAP: Record<MembershipRole, ReadonlySet<Permission>> = {
  viewer: new Set(VIEWER_PERMISSIONS),
  agent: new Set([...VIEWER_PERMISSIONS, ...AGENT_EXTRA_PERMISSIONS]),
  manager: new Set([
    ...VIEWER_PERMISSIONS,
    ...AGENT_EXTRA_PERMISSIONS,
    ...MANAGER_EXTRA_PERMISSIONS,
  ]),
  admin: new Set([
    ...VIEWER_PERMISSIONS,
    ...AGENT_EXTRA_PERMISSIONS,
    ...MANAGER_EXTRA_PERMISSIONS,
    ...ADMIN_EXTRA_PERMISSIONS,
  ]),
  owner: new Set([
    ...VIEWER_PERMISSIONS,
    ...AGENT_EXTRA_PERMISSIONS,
    ...MANAGER_EXTRA_PERMISSIONS,
    ...ADMIN_EXTRA_PERMISSIONS,
    ...OWNER_EXTRA_PERMISSIONS,
  ]),
};

export function hasClientPermission(
  role: MembershipRole | null | undefined,
  permission: Permission
): boolean {
  if (!role) return false;
  return CLIENT_ROLE_PERMISSION_MAP[role]?.has(permission) ?? false;
}

export function hasAnyClientPermission(
  role: MembershipRole | null | undefined,
  permissions: readonly Permission[]
): boolean {
  if (!role || permissions.length === 0) return false;
  return permissions.some((p) => hasClientPermission(role, p));
}

export function isFeatureEntitledClient(
  entitlements: Partial<Record<FeatureEntitlementKey, boolean>> | undefined,
  featureKey?: FeatureEntitlementKey
): boolean {
  if (!featureKey) return true;
  if (!entitlements || entitlements[featureKey] === undefined) {
    return true;
  }
  return Boolean(entitlements[featureKey]);
}

export function hasPlatformRole(
  platformRole: PlatformRole | null | undefined,
  allowed?: readonly PlatformRole[]
): boolean {
  if (!platformRole) return false;
  if (!allowed || allowed.length === 0) return true;
  return allowed.includes(platformRole);
}


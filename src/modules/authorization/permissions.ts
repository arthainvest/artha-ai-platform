export const PERMISSIONS = [
  // Organization
  "organization:read",
  "organization:update",
  "organization:delete",
  "organization:members:read",
  "organization:members:manage",

  // Users
  "users:read",
  "users:manage",

  // CRM foundation
  "contacts:read",
  "contacts:create",
  "contacts:update",
  "contacts:delete",
  "leads:read",
  "leads:create",
  "leads:update",
  "leads:delete",

  // Conversations
  "conversations:read",
  "conversations:manage",
  "conversations:assign",

  // AI configuration
  "ai_agents:read",
  "ai_agents:manage",

  // Knowledge base
  "knowledge:read",
  "knowledge:manage",
  "knowledge:approve",

  // Automation
  "automations:read",
  "automations:manage",
  "automations:execute",

  // Tasks
  "tasks:read",
  "tasks:create",
  "tasks:update",
  "tasks:assign",
  "tasks:complete",
  "tasks:cancel",

  // Notifications
  "notifications:read",
  "notifications:manage_own",

  // Consent & Communications
  "consent:read",
  "consent:manage",
  "communications:read",
  "communications:manage",

  // Professionals & Brand Passport (R1)
  "professionals:read",
  "professionals:create",
  "professionals:update",
  "professionals:archive",
  "brand_passport:read",
  "brand_passport:create",
  "brand_passport:update",
  "brand_passport:submit",
  "brand_passport:review",
  "brand_passport:approve",
  "brand_passport:read_history",

  // Credential Vault, Disclosures, Brand Facts, Assets & Testimonials (R2)
  "credentials:read",
  "credentials:create",
  "credentials:update",
  "credentials:submit",
  "credentials:review",
  "credentials:revoke",
  "credentials:read_evidence",
  "disclosures:read",
  "disclosures:manage",
  "disclosures:review",
  "brand_facts:read",
  "brand_facts:manage",
  "brand_facts:review",
  "brand_assets:read",
  "brand_assets:manage",
  "brand_assets:review",
  "testimonials:read",
  "testimonials:manage",
  "testimonials:review",

  // Digital Trust Pages (R3)
  "trust_pages:read",
  "trust_pages:create",
  "trust_pages:update",
  "trust_pages:preview",
  "trust_pages:publish",
  "trust_pages:unpublish",
  "trust_pages:archive",
  "trust_pages:read_history",

  // AI Brand Twin & Content Studio (R4)
  "brand_twin:read",
  "brand_twin:configure",
  "content:read",
  "content:create",
  "content:update",
  "content:generate",
  "content:regenerate",
  "content:archive",
  "content:read_history",
  "content:export",
  "content_templates:read",
  "content_templates:manage",

  // Compliance Preflight, Human Review & Publication (R5)
  "compliance:read",
  "compliance:evaluate",
  "compliance:submit_review",
  "compliance:review",
  "compliance:acknowledge_warning",
  "compliance:approve",
  "compliance:reject",
  "compliance:revoke_approval",
  "compliance:read_history",
  "compliance_policies:read",
  "compliance_policies:manage",
  "content:authorize_publication",

  // Public Enquiries, Appointments & Availability (R6)
  "enquiries:read",
  "enquiries:manage",
  "leads:assign",
  "leads:archive",
  "appointments:read",
  "appointments:create",
  "appointments:update",
  "appointments:cancel",
  "appointments:reschedule",
  "appointments:complete",
  "availability:read",
  "availability:manage",
  "appointment_types:manage",

  // Growth Attribution, Analytics & Monthly Reports (R7)
  "analytics:read",
  "analytics:read_organization",
  "campaigns:read",
  "campaigns:create",
  "campaigns:update",
  "campaigns:archive",
  "growth_reports:read",
  "growth_reports:generate",
  "growth_reports:export",

  // Audit
  "audit_logs:read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const PERMISSION_SET: ReadonlySet<string> = new Set(PERMISSIONS);

export function isValidPermission(value: string): value is Permission {
  return PERMISSION_SET.has(value);
}


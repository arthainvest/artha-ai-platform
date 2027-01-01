import type { QueryClient } from "@tanstack/react-query";

/**
 * Tenant- and professional-scoped TanStack Query key factory.
 * Every organization or professional resource key embeds its scope ID
 * to guarantee zero cross-organization or cross-professional cache leakage.
 */
export const queryKeys = {
  auth: {
    all: ["auth"] as const,
    me: () => ["auth", "me"] as const,
  },
  verticals: {
    all: ["verticals"] as const,
    list: (enabledOnly?: boolean) =>
      ["verticals", { enabledOnly: Boolean(enabledOnly) }] as const,
  },
  platform: {
    all: ["platform"] as const,
    me: () => ["platform", "me"] as const,
    organizations: (filters?: Record<string, unknown>) =>
      ["platform", "organizations", filters ?? {}] as const,
    credentialReviews: (filters?: Record<string, unknown>) =>
      ["platform", "credential-reviews", filters ?? {}] as const,
    audit: (filters?: Record<string, unknown>) =>
      ["platform", "audit", filters ?? {}] as const,
  },
  org: (organizationId: string) => ({
    all: ["org", organizationId] as const,
    detail: () => ["org", organizationId, "detail"] as const,
    members: () => ["org", organizationId, "members"] as const,
    professionals: () => ["org", organizationId, "professionals"] as const,
    professional: (professionalId: string) => ({
      all: ["org", organizationId, "professional", professionalId] as const,
      onboarding: () =>
        ["org", organizationId, "professional", professionalId, "onboarding"] as const,
      brandPassport: () =>
        ["org", organizationId, "professional", professionalId, "brand-passport"] as const,
      trustReadiness: () =>
        ["org", organizationId, "professional", professionalId, "trust-readiness"] as const,
      trustPage: () =>
        ["org", organizationId, "professional", professionalId, "trust-page"] as const,
      contents: (filters?: Record<string, unknown>) =>
        ["org", organizationId, "professional", professionalId, "contents", filters ?? {}] as const,
      analytics: (filters?: Record<string, unknown>) =>
        ["org", organizationId, "professional", professionalId, "analytics", filters ?? {}] as const,
    }),
    crm: {
      leads: (filters?: Record<string, unknown>) =>
        ["org", organizationId, "crm", "leads", filters ?? {}] as const,
      contacts: (filters?: Record<string, unknown>) =>
        ["org", organizationId, "crm", "contacts", filters ?? {}] as const,
      conversations: (filters?: Record<string, unknown>) =>
        ["org", organizationId, "crm", "conversations", filters ?? {}] as const,
      tasks: (filters?: Record<string, unknown>) =>
        ["org", organizationId, "crm", "tasks", filters ?? {}] as const,
    },
  }),
  public: {
    trustPage: (slug: string) => ["public", "trust-page", slug] as const,
  },
} as const;

/**
 * Clears all cached server state on sign-out or identity switch.
 */
export function clearIdentityScopedCache(queryClient: QueryClient): void {
  queryClient.clear();
}

/**
 * Invalidates all cached queries belonging to a specific organization.
 */
export async function invalidateOrganizationScope(
  queryClient: QueryClient,
  organizationId: string
): Promise<void> {
  await queryClient.invalidateQueries({
    queryKey: ["org", organizationId],
  });
}


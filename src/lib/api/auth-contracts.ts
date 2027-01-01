/**
 * Typed frontend contracts aligned with actual backend auth & bootstrap endpoints:
 * - GET /api/auth/me
 * - GET /api/platform/me
 * - GET /api/organizations
 * - GET /api/verticals
 */

export type OrganizationStatus = "active" | "suspended" | "archived";
export type MembershipRole = "owner" | "admin" | "manager" | "agent" | "viewer";
export type MembershipStatus = "active" | "invited" | "suspended";
export type UserStatus = "active" | "invited" | "disabled";
export type PlatformRole = "platform_admin" | "platform_reviewer";

export interface AuthenticatedUserDto {
  id: string;
  email: string;
  fullName: string | null;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMembershipDto {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationStatus: OrganizationStatus;
  role: MembershipRole;
  membershipStatus: MembershipStatus;
}

export interface AuthMeResponse {
  user: AuthenticatedUserDto;
  memberships: OrganizationMembershipDto[];
  platformRole: PlatformRole | null;
}

export interface PlatformMeResponse {
  user: AuthenticatedUserDto;
  role: PlatformRole;
  permissions: string[];
}

export interface VerticalDefinitionDto {
  id: string;
  displayName: string;
  description: string;
  enabled: boolean;
}

export interface VerticalsResponse {
  verticals: VerticalDefinitionDto[];
}


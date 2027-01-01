import * as React from "react";
import {
  AlertTriangle,
  Archive,
  Ban,
  CheckCircle2,
  Clock,
  FileEdit,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type DomainStatus =
  | "draft"
  | "active"
  | "published"
  | "pending"
  | "submitted"
  | "under_review"
  | "approved"
  | "authorized"
  | "rejected"
  | "changes_requested"
  | "suspended"
  | "archived"
  | "expired"
  | "revoked"
  | "unpublished"
  | "unavailable"
  | "failed"
  | "invalidated";

interface StatusMeta {
  label: string;
  variant: NonNullable<BadgeProps["variant"]>;
  icon: LucideIcon;
}

const DOMAIN_STATUS_META: Record<DomainStatus, StatusMeta> = {
  draft: { label: "Draft", variant: "neutral", icon: FileEdit },
  active: { label: "Active", variant: "success", icon: CheckCircle2 },
  published: { label: "Published", variant: "success", icon: CheckCircle2 },
  pending: { label: "Pending", variant: "warning", icon: Clock },
  submitted: { label: "Submitted", variant: "info", icon: Clock },
  under_review: { label: "Under review", variant: "info", icon: Clock },
  approved: { label: "Approved", variant: "success", icon: CheckCircle2 },
  authorized: { label: "Authorized", variant: "success", icon: ShieldCheck },
  rejected: { label: "Rejected", variant: "error", icon: XCircle },
  changes_requested: {
    label: "Changes required",
    variant: "warning",
    icon: AlertTriangle,
  },
  suspended: { label: "Suspended", variant: "error", icon: Ban },
  archived: { label: "Archived", variant: "neutral", icon: Archive },
  expired: { label: "Expired", variant: "warning", icon: Clock },
  revoked: { label: "Revoked", variant: "error", icon: ShieldOff },
  unpublished: { label: "Unpublished", variant: "neutral", icon: Archive },
  unavailable: { label: "Unavailable", variant: "neutral", icon: ShieldAlert },
  failed: { label: "Failed", variant: "error", icon: XCircle },
  invalidated: { label: "Invalidated", variant: "warning", icon: AlertTriangle },
};

export interface StatusBadgeProps {
  status: DomainStatus;
  labelOverride?: string;
  className?: string;
}

export function StatusBadge({
  status,
  labelOverride,
  className,
}: StatusBadgeProps) {
  const meta = DOMAIN_STATUS_META[status];
  const Icon = meta.icon;
  return (
    <Badge variant={meta.variant} className={className}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{labelOverride ?? meta.label}</span>
    </Badge>
  );
}

/**
 * Compliance Preflight & Review visual semantics.
 * GREEN is explicitly framed as preflight check passage — never as regulatory certification.
 */
export type ComplianceStatusKey =
  | "green"
  | "amber"
  | "red"
  | "evaluation_unavailable"
  | "review_pending"
  | "changes_required"
  | "publication_invalidated";

const COMPLIANCE_META: Record<ComplianceStatusKey, StatusMeta> = {
  green: {
    label: "GREEN — No automated flags",
    variant: "success",
    icon: ShieldCheck,
  },
  amber: {
    label: "AMBER — Requires acknowledgement",
    variant: "warning",
    icon: AlertTriangle,
  },
  red: {
    label: "RED — Blocked by policy",
    variant: "error",
    icon: ShieldAlert,
  },
  evaluation_unavailable: {
    label: "Evaluation unavailable",
    variant: "neutral",
    icon: ShieldOff,
  },
  review_pending: {
    label: "Review pending",
    variant: "info",
    icon: Clock,
  },
  changes_required: {
    label: "Changes required",
    variant: "warning",
    icon: AlertTriangle,
  },
  publication_invalidated: {
    label: "Publication invalidated",
    variant: "error",
    icon: ShieldOff,
  },
};

export function ComplianceStatusBadge({
  status,
  className,
}: {
  status: ComplianceStatusKey;
  className?: string;
}) {
  const meta = COMPLIANCE_META[status];
  const Icon = meta.icon;
  return (
    <Badge variant={meta.variant} className={cn("font-medium", className)}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}

/**
 * Credential verification badge strictly distinguishing internal approval
 * from independent third-party verification.
 */
export type CredentialVerificationStatus =
  | "self_reported"
  | "submitted"
  | "under_review"
  | "internally_approved"
  | "independently_verified"
  | "rejected"
  | "expired"
  | "revoked";

const CREDENTIAL_META: Record<CredentialVerificationStatus, StatusMeta> = {
  self_reported: { label: "Self-reported", variant: "neutral", icon: FileEdit },
  submitted: { label: "Submitted", variant: "info", icon: Clock },
  under_review: { label: "Under review", variant: "info", icon: Clock },
  internally_approved: {
    label: "Internally approved (Not independently verified)",
    variant: "primary",
    icon: CheckCircle2,
  },
  independently_verified: {
    label: "Independently verified",
    variant: "success",
    icon: ShieldCheck,
  },
  rejected: { label: "Rejected", variant: "error", icon: XCircle },
  expired: { label: "Expired", variant: "warning", icon: Clock },
  revoked: { label: "Revoked", variant: "error", icon: ShieldOff },
};

export function CredentialVerificationBadge({
  status,
  className,
}: {
  status: CredentialVerificationStatus;
  className?: string;
}) {
  const meta = CREDENTIAL_META[status];
  const Icon = meta.icon;
  return (
    <Badge variant={meta.variant} className={className}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}


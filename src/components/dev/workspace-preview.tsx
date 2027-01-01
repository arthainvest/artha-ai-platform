"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Shield, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { DevPreviewData } from "@/lib/dev/fixtures";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PlatformShell } from "@/components/layout/platform-shell";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { PageContainer } from "@/components/shared/page-container";
import { PageHeader } from "@/components/shared/page-header";
import {
  ComplianceStatusBadge,
  CredentialVerificationBadge,
  StatusBadge,
} from "@/components/shared/status-badge";

export function WorkspacePreview({ data }: { data: DevPreviewData }) {
  const [shellMode, setShellMode] = React.useState<"workspace" | "platform">(
    "workspace"
  );

  const previewNotice = (
    <Alert variant="info" title="Development Preview (Synthetic Fixtures)">
      This view validates the Phase F0 layout shell, sidebar hierarchy, and
      component composition using strictly fictional data from{" "}
      <code className="text-code">r10-synthetic-fixtures.ts</code>. Actual
      dashboard analytics and module workflows belong to Phases F1–F10.
    </Alert>
  );

  const headerActions = (
    <div className="flex items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        onClick={() =>
          setShellMode((m) => (m === "workspace" ? "platform" : "workspace"))
        }
      >
        <Shield className="h-3.5 w-3.5" />
        <span>
          {shellMode === "workspace" ? "Preview Platform Shell" : "Preview Workspace Shell"}
        </span>
      </Button>
      <Button asChild variant="ghost" size="sm">
        <Link href="/dev/ui">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Showcase</span>
        </Link>
      </Button>
    </div>
  );

  if (shellMode === "platform") {
    return (
      <PlatformShell
        breadcrumbs={[
          { label: "Platform Governance", href: "/dev/ui/workspace" },
          { label: "Shell Preview" },
        ]}
        platformRole="platform_admin"
        userDisplayName={data.userDisplayName}
        isPreviewMode
        activeHrefOverride="/platform"
        onSelectUnimplementedItem={(item) =>
          toast.info(`${item.label} is scheduled for ${item.plannedPhase ?? "an upcoming phase"}.`)
        }
      >
        <PageContainer maxWidth="default" className="space-y-6">
          <PageHeader
            eyebrow="Platform Administration Foundation"
            title="Platform Governance Shell Preview"
            description="Separate administrative shell foundation for cross-tenant reviews, entitlements, and audit oversight (Phase F10)."
            actions={headerActions}
          />
          {previewNotice}
          <Card>
            <CardHeader>
              <CardTitle>Cross-Tenant Governance Boundary</CardTitle>
              <CardDescription>
                Platform navigation is strictly gated by server-side{" "}
                <code className="text-code">platform_admin</code> and{" "}
                <code className="text-code">platform_reviewer</code> roles.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-secondary">
              Administrative modules (Organizations, Credential Reviews, Content
              Reviews, Policies, Entitlements, Operations, Audit History) will
              be implemented in Phase F10.
            </CardContent>
          </Card>
        </PageContainer>
      </PlatformShell>
    );
  }

  return (
    <WorkspaceShell
      breadcrumbs={[
        { label: data.organization.name, href: "/dev/ui/workspace" },
        { label: "Workspace Preview" },
      ]}
      accessContext={data.accessContext}
      organizationName={data.organization.name}
      professionalName={data.professional.displayName}
      userDisplayName={data.userDisplayName}
      userRoleLabel={data.userRoleLabel}
      headerActions={headerActions}
      isPreviewMode
      activeHrefOverride="/workspace"
      onSelectUnimplementedItem={(item) =>
        toast.info(`${item.label} is scheduled for ${item.plannedPhase ?? "an upcoming phase"}.`)
      }
    >
      <PageContainer maxWidth="default" className="space-y-6">
        <PageHeader
          eyebrow="Phase F0 · Workspace Shell Validation"
          title={`Welcome, ${data.professional.displayName}`}
          description="Representative layout preview validating sidebar navigation, header context, typography, and surface hierarchy."
        />

        {previewNotice}

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Brand Passport (Synthetic)</span>
                </CardTitle>
                <StatusBadge status="active" />
              </div>
              <CardDescription>
                Target Vertical: Mutual Fund Distributor (MFD)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-code rounded bg-surface-subtle px-2 py-0.5">
                  {data.credential.credentialIdentifier}
                </span>
                <CredentialVerificationBadge
                  status={data.credential.verificationStatus}
                />
              </div>
              <p className="text-secondary">{data.disclosure.disclosureText}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Digital Trust Page & Content (Synthetic)</CardTitle>
                <Badge variant="outline">Slug: /{data.trustPage.slug}</Badge>
              </div>
              <CardDescription>{data.trustPage.pageTitle}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-foreground">{data.trustPage.headline}</p>
              <div className="flex flex-wrap items-center gap-2">
                <ComplianceStatusBadge status="green" />
                <Badge variant="neutral">
                  {data.appointmentType.name} ({data.appointmentType.durationMinutes}m)
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </PageContainer>
    </WorkspaceShell>
  );
}


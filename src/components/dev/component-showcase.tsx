"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, MoreHorizontal, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { DevPreviewData, SyntheticContentRow } from "@/lib/dev/fixtures";
import { BRAND_CONFIG } from "@/config/brand";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  EmptyState,
  ErrorState,
  FeatureUnavailableState,
  ForbiddenState,
  LoadingState,
  ProviderUnavailableState,
} from "@/components/feedback/state-views";
import { FormErrorBanner, FormField } from "@/components/forms/form-field";
import { BrandMark } from "@/components/shared/brand-mark";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  DataTable,
  type DataTableColumn,
} from "@/components/shared/data-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { MetricCard } from "@/components/shared/metric-card";
import { PageContainer } from "@/components/shared/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { PaginationControls } from "@/components/shared/pagination-controls";
import { SearchInput } from "@/components/shared/search-input";
import { SectionHeader } from "@/components/shared/section-header";
import {
  ComplianceStatusBadge,
  CredentialVerificationBadge,
  StatusBadge,
} from "@/components/shared/status-badge";

const COLOR_SWATCHES = [
  { name: "Canvas", token: "--canvas", hex: "#F8F9FB", cls: "bg-canvas" },
  { name: "Surface", token: "--surface", hex: "#FFFFFF", cls: "bg-surface" },
  { name: "Primary", token: "--primary", hex: "#244C3C", cls: "bg-primary" },
  {
    name: "Primary Subtle",
    token: "--primary-subtle",
    hex: "#EAF1EC",
    cls: "bg-primary-subtle",
  },
  { name: "Foreground", token: "--foreground", hex: "#17211C", cls: "bg-foreground" },
  {
    name: "Muted Text",
    token: "--muted-foreground",
    hex: "#64748B",
    cls: "bg-muted-foreground",
  },
  { name: "Border", token: "--border", hex: "#E5E7EB", cls: "bg-border" },
  { name: "Success", token: "--success", hex: "#15803D", cls: "bg-success" },
  { name: "Warning", token: "--warning", hex: "#B45309", cls: "bg-warning" },
  { name: "Error", token: "--error", hex: "#B91C1C", cls: "bg-error" },
  { name: "Info", token: "--info", hex: "#1D4ED8", cls: "bg-info" },
] as const;

export function ComponentShowcase({ data }: { data: DevPreviewData }) {
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [switchChecked, setSwitchChecked] = React.useState(true);
  const [checkboxChecked, setCheckboxChecked] = React.useState(true);
  const [radioValue, setRadioValue] = React.useState("mfd");

  const filteredRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.syntheticContentRows.filter(
      (r) =>
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.contentType.toLowerCase().includes(q)
    );
    return sortDir === "asc" ? list : [...list].reverse();
  }, [data.syntheticContentRows, search, sortDir]);

  const columns: DataTableColumn<SyntheticContentRow>[] = [
    {
      key: "title",
      header: "Content Draft (Fictional)",
      sortable: true,
      render: (row) => (
        <div>
          <p className="font-medium text-foreground">{row.title}</p>
          <p className="text-caption">{row.contentType}</p>
        </div>
      ),
    },
    {
      key: "compliance",
      header: "Preflight",
      render: (row) => <ComplianceStatusBadge status={row.complianceStatus} />,
    },
    {
      key: "status",
      header: "Workflow",
      render: (row) => <StatusBadge status={row.workflowStatus} />,
    },
    {
      key: "updated",
      header: "Revision",
      align: "right",
      render: (row) => <span className="text-caption">{row.updatedLabel}</span>,
    },
  ];

  return (
    <div className="min-h-screen bg-canvas text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/">
              <BrandMark showProvisionalTag />
            </Link>
            <Badge variant="warning">Dev Only · Synthetic Fixtures</Badge>
          </div>
          <Button asChild size="sm">
            <Link href="/dev/ui/workspace">
              <span>Workspace Preview</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </header>

      <PageContainer maxWidth="default" className="space-y-8">
        <PageHeader
          eyebrow="Phase F0 · Design System Reference"
          title={`${BRAND_CONFIG.displayName} Component Showcase`}
          description="Development-only visual reference for tokens, typography, accessible primitives, status semantics, and state views using strictly fictional fixtures."
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                toast.success("Synthetic preview notification", {
                  description: "Toast notifications use Sonner with light tokens.",
                })
              }
            >
              Trigger Toast
            </Button>
          }
        />

        {/* 1. Color Tokens */}
        <section className="space-y-3">
          <SectionHeader
            title="Design Tokens"
            description="Semantic light-mode palette driven by CSS custom properties."
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {COLOR_SWATCHES.map((swatch) => (
              <Card key={swatch.name} className="overflow-hidden">
                <div className={`h-12 w-full border-b border-border ${swatch.cls}`} />
                <CardContent className="p-3">
                  <p className="text-xs font-medium text-foreground">{swatch.name}</p>
                  <p className="text-code text-muted-foreground">{swatch.hex}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* 2. Typography */}
        <section className="space-y-3">
          <SectionHeader
            title="Typography Hierarchy"
            description="Offline-safe system font stack with tabular numerals for financial and analytics data."
          />
          <Card>
            <CardContent className="space-y-3 p-5">
              <p className="text-display">Display Heading — 30px / 600</p>
              <p className="text-page-heading">Page Heading — 22px / 600</p>
              <p className="text-section-heading">Section Heading — 16px / 600</p>
              <p className="text-card-heading">Card Heading — 15px / 600</p>
              <p className="text-body">
                Body Text — 14px regular for readable workflows and compliance copy.
              </p>
              <p className="text-secondary">
                Secondary Text — 14px muted slate for supporting context.
              </p>
              <p className="text-caption">
                Caption Text — 12px for helper text, timestamps, and metadata.
              </p>
              <div className="flex flex-wrap items-center gap-6 pt-1">
                <span className="text-sm font-medium text-numeric">
                  Numeric (Tabular): ₹12,45,000 · 98.4%
                </span>
                <span className="rounded bg-surface-subtle px-2 py-0.5 text-code">
                  ARN-000000-SYNTH
                </span>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 3. Buttons & Badges */}
        <section className="space-y-3">
          <SectionHeader
            title="Buttons & Domain Status Semantics"
            description="Consistent button variants and non-color-only status badges."
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Button Variants</CardTitle>
                <CardDescription>Primary, secondary, subtle, ghost, destructive, and sizes.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-2">
                <Button variant="primary">Primary</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="subtle">Subtle</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="destructive">Destructive</Button>
                <Button variant="primary" disabled>
                  Disabled
                </Button>
                <Button size="sm" variant="secondary">
                  Small
                </Button>
                <Button size="lg" variant="primary">
                  Large
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Status & Compliance Badges</CardTitle>
                <CardDescription>
                  GREEN indicates no automated flags — never regulatory certification.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <StatusBadge status="draft" />
                <StatusBadge status="active" />
                <StatusBadge status="pending" />
                <StatusBadge status="under_review" />
                <StatusBadge status="approved" />
                <StatusBadge status="rejected" />
                <StatusBadge status="suspended" />
                <StatusBadge status="expired" />
                <StatusBadge status="revoked" />
                <ComplianceStatusBadge status="green" />
                <ComplianceStatusBadge status="amber" />
                <ComplianceStatusBadge status="red" />
                <ComplianceStatusBadge status="evaluation_unavailable" />
                <CredentialVerificationBadge status="internally_approved" />
                <CredentialVerificationBadge status="independently_verified" />
              </CardContent>
            </Card>
          </div>
        </section>

        {/* 4. Form Controls */}
        <section className="space-y-3">
          <SectionHeader
            title="Form Foundation"
            description="Accessible labels, required indicators, inline validation, and Radix controls."
          />
          <Card>
            <CardContent className="grid gap-5 p-5 sm:grid-cols-2">
              <FormField
                id="synth-name"
                label="Display Name"
                required
                hint="Shown on your Digital Trust Page."
              >
                <Input id="synth-name" defaultValue={data.professional.displayName} />
              </FormField>

              <FormField
                id="synth-arn"
                label="AMFI ARN Identifier"
                required
                error="Example inline validation error: ARN format must match ARN-XXXXXX."
              >
                <Input
                  id="synth-arn"
                  aria-invalid="true"
                  aria-describedby="synth-arn-error"
                  defaultValue="INVALID"
                />
              </FormField>

              <FormField id="synth-vertical" label="Target Vertical">
                <Select defaultValue="mfd">
                  <SelectTrigger id="synth-vertical">
                    <SelectValue placeholder="Select vertical" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mfd">Mutual Fund Distributor (V1)</SelectItem>
                    <SelectItem value="insurance" disabled>
                      Insurance Advisor (Disabled)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <FormField id="synth-bio" label="Professional Summary">
                <Textarea
                  id="synth-bio"
                  defaultValue={data.trustPage.headline}
                />
              </FormField>

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="synth-consent"
                    checked={checkboxChecked}
                    onCheckedChange={(v) => setCheckboxChecked(Boolean(v))}
                  />
                  <Label htmlFor="synth-consent">
                    Require human review before publication
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id="synth-switch"
                    checked={switchChecked}
                    onCheckedChange={setSwitchChecked}
                  />
                  <Label htmlFor="synth-switch">
                    Enable appointment booking CTA
                  </Label>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Vertical Scope</Label>
                <RadioGroup value={radioValue} onValueChange={setRadioValue}>
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="mfd" id="r-mfd" />
                    <Label htmlFor="r-mfd">Mutual Fund Distributor</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="firm" id="r-firm" />
                    <Label htmlFor="r-firm">Multi-Advisor Firm</Label>
                  </div>
                </RadioGroup>
              </div>

              <div className="sm:col-span-2">
                <FormErrorBanner message="Example form-level error banner: Optimistic revision conflict (409). Refresh to load latest draft." />
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 5. Alerts, Dialogs, Dropdowns, Tabs, Progress */}
        <section className="space-y-3">
          <SectionHeader title="Alerts, Overlays, Tabs & Progress" />
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2.5">
              <Alert variant="info" title="Provisional Brand Notice">
                {BRAND_CONFIG.provisionalNotice}
              </Alert>
              <Alert variant="success" title="Preflight Passed (GREEN)">
                No automated compliance flags detected. Human approval is still required prior to publication.
              </Alert>
              <Alert variant="warning" title="AMBER Warning">
                Contains time-horizon phrasing that requires explicit reviewer acknowledgement.
              </Alert>
              <Alert variant="error" title="RED Policy Block">
                Guaranteed-return language is prohibited by policy.
              </Alert>
            </div>

            <Card>
              <CardContent className="space-y-5 p-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">Brand Passport Readiness (Synthetic)</span>
                    <span className="text-numeric text-muted-foreground">75%</span>
                  </div>
                  <Progress value={75} aria-label="Brand Passport readiness" />
                </div>

                <Separator />

                <Tabs defaultValue="dialogs">
                  <TabsList>
                    <TabsTrigger value="dialogs">Dialogs & Menus</TabsTrigger>
                    <TabsTrigger value="metrics">Metric Cards</TabsTrigger>
                  </TabsList>
                  <TabsContent value="dialogs" className="flex flex-wrap gap-2 pt-2">
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button variant="secondary" size="sm">
                          Open Dialog
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Synthetic Dialog Preview</DialogTitle>
                          <DialogDescription>
                            Radix Dialog handles focus trapping, Escape key closing, and ARIA labelling.
                          </DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                          <Button variant="secondary" size="sm">
                            Close
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setConfirmOpen(true)}
                    >
                      Open Confirm Dialog
                    </Button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="secondary" size="sm">
                          <MoreHorizontal className="h-4 w-4" />
                          <span>Actions Menu</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Row Actions</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => toast.info("Preview action")}>
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Run Preflight</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => toast.info("Approved")}>
                          <Check className="h-3.5 w-3.5" />
                          <span>Mark Reviewed</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TabsContent>
                  <TabsContent value="metrics" className="grid grid-cols-2 gap-3 pt-2">
                    <MetricCard
                      label="Published Pages (Synthetic)"
                      value={1}
                      helperText="Active Trust Page"
                    />
                    <MetricCard
                      label="Conversion Rate"
                      value={null}
                      helperText="Zero denominator safe"
                    />
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* 6. DataTable, FilterBar, Pagination */}
        <section className="space-y-3">
          <SectionHeader
            title="Table, Filter & Pagination Foundation"
            description="Accessible table semantics with search, sort indicator, and pagination controls."
          />
          <FilterBar>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Filter fictional drafts…"
              className="w-full sm:w-72"
            />
          </FilterBar>
          <DataTable
            columns={columns}
            data={filteredRows}
            getRowKey={(r) => r.id}
            sortKey="title"
            sortDirection={sortDir}
            onSortChange={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            rowActions={() => (
              <Button variant="ghost" size="sm">
                View
              </Button>
            )}
          />
          <PaginationControls
            page={page}
            totalPages={3}
            totalItems={filteredRows.length}
            onPageChange={setPage}
          />
        </section>

        {/* 7. State Views */}
        <section className="space-y-3">
          <SectionHeader
            title="Loading, Empty & Error Boundaries"
            description="Consistent reusable feedback states across all application routes."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <LoadingState rows={3} />
            <EmptyState
              title="No enquiries yet"
              description="Enquiries submitted from your published Trust Page will appear here."
            />
            <ErrorState
              title="Unable to load drafts"
              description="A temporary server error occurred."
              onRetry={() => toast.info("Retry triggered")}
            />
            <ForbiddenState />
            <FeatureUnavailableState />
            <ProviderUnavailableState onRetry={() => toast.info("Retry triggered")} />
          </div>
        </section>
      </PageContainer>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Confirm synthetic action?"
        description="This confirmation dialog demonstrates focus management and destructive/primary button pairing."
        confirmLabel="Confirm"
        onConfirm={() => {
          setConfirmOpen(false);
          toast.success("Confirmed");
        }}
      />
    </div>
  );
}


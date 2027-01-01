import Link from "next/link";
import { ArrowRight, ShieldCheck, Sparkles, Globe } from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { BrandMark } from "@/components/shared/brand-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  const isDev = process.env.NODE_ENV === "development";

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-foreground">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <BrandMark showProvisionalTag />
          <div className="flex items-center gap-2">
            {isDev && (
              <Button asChild variant="secondary" size="sm">
                <Link href="/dev/ui">
                  <span>Dev UI Preview</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="max-w-2xl space-y-4">
          <Badge variant="primary">Phase F0 · Frontend Foundation</Badge>
          <h1 className="text-display">
            Digital branding, trust, and client growth for financial professionals
          </h1>
          <p className="text-secondary text-base leading-relaxed">
            {BRAND_CONFIG.displayName} (by {BRAND_CONFIG.company.legalName})
            centralizes your Brand Passport, compliance-preflighted content,
            Digital Trust Page, and client enquiry workflows.
          </p>
          {isDev && (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button asChild>
                <Link href="/dev/ui">
                  <span>Open Component Showcase</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/dev/ui/workspace">
                  <span>Open Workspace Preview</span>
                </Link>
              </Button>
            </div>
          )}
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Brand Passport</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-secondary">
              Centralized source of truth for professional identity, ARN/EUIN
              credentials, approved facts, and mandatory disclosures.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Compliance Preflight</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-secondary">
              Automated GREEN / AMBER / RED policy checks paired with human
              review and version-bound publication authorization.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Digital Trust Page</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-secondary">
              Public advisory identity, digital business card, enquiry capture,
              and appointment scheduling backed by server-enforced tenants.
            </CardContent>
          </Card>
        </div>
      </main>

      <footer className="border-t border-border bg-surface py-5">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            {BRAND_CONFIG.company.legalName} · {BRAND_CONFIG.provisionalNotice}
          </span>
          <span>V1 Target Vertical: Mutual Fund Distributors (MFD)</span>
        </div>
      </footer>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Shield } from "lucide-react";
import {
  filterPlatformNavigation,
  isNavItemActive,
  type PlatformNavItem,
} from "@/config/navigation";
import type { PlatformRole } from "@/lib/api/auth-contracts";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/shared/brand-mark";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AppHeader } from "@/components/layout/app-header";
import { type BreadcrumbItem } from "@/components/layout/breadcrumbs";
import { NavIcon } from "@/components/layout/nav-icon";

const PLATFORM_GROUPS: readonly PlatformNavItem["group"][] = [
  "GOVERNANCE",
  "REVIEWS",
  "CONFIGURATION",
  "OPERATIONS",
];

export interface PlatformShellProps {
  children: React.ReactNode;
  breadcrumbs: readonly BreadcrumbItem[];
  platformRole: PlatformRole | null;
  userDisplayName?: string;
  isPreviewMode?: boolean;
  activeHrefOverride?: string;
  onSelectUnimplementedItem?: (item: PlatformNavItem) => void;
}

/**
 * Reusable Platform Administration Shell.
 * Visually distinct from the tenant workspace with explicit governance framing.
 * Note: Actual route access is always enforced server-side by platform.auth.ts.
 */
export function PlatformShell({
  children,
  breadcrumbs,
  platformRole,
  userDisplayName,
  isPreviewMode = false,
  activeHrefOverride,
  onSelectUnimplementedItem,
}: PlatformShellProps) {
  const pathname = usePathname();
  const currentPath = activeHrefOverride ?? pathname;
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const navItems = React.useMemo(
    () => filterPlatformNavigation(platformRole),
    [platformRole]
  );

  const renderNav = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
        <Link
          href={isPreviewMode ? "/dev/ui" : "/"}
          className="rounded-md"
          onClick={onNavigate}
        >
          <BrandMark />
        </Link>
        <Badge variant="outline" className="text-[10px]">
          <Shield className="h-3 w-3 text-primary" aria-hidden="true" />
          <span>Platform</span>
        </Badge>
      </div>

      <nav
        aria-label="Platform administration navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {PLATFORM_GROUPS.map((group) => {
          const items = navItems.filter((item) => item.group === group);
          if (items.length === 0) return null;

          return (
            <div key={group} className="space-y-1">
              <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group}
              </p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = isNavItemActive(currentPath, item.href);
                  const baseClass = cn(
                    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                    active
                      ? "bg-selected font-medium text-selected-foreground"
                      : item.implemented
                        ? "text-foreground-secondary hover:bg-hover hover:text-foreground"
                        : "text-muted-foreground/80 hover:bg-hover/60"
                  );

                  if (item.implemented) {
                    return (
                      <li key={item.id}>
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          aria-current={active ? "page" : undefined}
                          className={baseClass}
                        >
                          <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      </li>
                    );
                  }

                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={!onSelectUnimplementedItem}
                        onClick={() => {
                          onSelectUnimplementedItem?.(item);
                          onNavigate?.();
                        }}
                        className={cn(
                          baseClass,
                          !onSelectUnimplementedItem && "cursor-not-allowed opacity-70",
                          onSelectUnimplementedItem && "cursor-pointer"
                        )}
                      >
                        <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                        <span className="flex-1 truncate text-left">
                          {item.label}
                        </span>
                        {item.plannedPhase && (
                          <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {item.plannedPhase}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-canvas text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      <aside
        aria-label="Platform administration sidebar"
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-border bg-surface"
      >
        {renderNav()}
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">
            Platform administration navigation
          </SheetTitle>
          {renderNav(() => setMobileOpen(false))}
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          breadcrumbs={breadcrumbs}
          userDisplayName={userDisplayName}
          userRoleLabel={
            platformRole === "platform_admin"
              ? "Platform Admin"
              : platformRole === "platform_reviewer"
                ? "Platform Reviewer"
                : undefined
          }
          onOpenMobileMenu={() => setMobileOpen(true)}
          isPreviewMode={isPreviewMode}
        />
        <main id="main-content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}


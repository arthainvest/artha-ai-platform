"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  filterWorkspaceNavigation,
  isNavItemActive,
  type WorkspaceNavItem,
} from "@/config/navigation";
import type { ClientAccessContext } from "@/lib/auth/client-permissions";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/shared/brand-mark";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  AppHeader,
  type AppHeaderProps,
} from "@/components/layout/app-header";
import { type BreadcrumbItem } from "@/components/layout/breadcrumbs";
import { NavIcon } from "@/components/layout/nav-icon";

const GROUP_ORDER: readonly WorkspaceNavItem["group"][] = [
  "WORKSPACE",
  "BUSINESS",
  "GROWTH",
  "PREFERENCES",
];

const SIDEBAR_COLLAPSE_STORAGE_KEY = "artha.ui.sidebarCollapsed";

export interface WorkspaceShellProps {
  children: React.ReactNode;
  breadcrumbs: readonly BreadcrumbItem[];
  accessContext: ClientAccessContext;
  organizationName?: string;
  professionalName?: string;
  userDisplayName?: string;
  userRoleLabel?: string;
  headerActions?: AppHeaderProps["actions"];
  isPreviewMode?: boolean;
  /** Optional custom active path override (useful in /dev/ui preview). */
  activeHrefOverride?: string;
  /** Optional handler when clicking an unimplemented preview item. */
  onSelectUnimplementedItem?: (item: WorkspaceNavItem) => void;
}

export function WorkspaceShell({
  children,
  breadcrumbs,
  accessContext,
  organizationName,
  professionalName,
  userDisplayName,
  userRoleLabel,
  headerActions,
  isPreviewMode = false,
  activeHrefOverride,
  onSelectUnimplementedItem,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const currentPath = activeHrefOverride ?? pathname;
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const collapsed = React.useSyncExternalStore(
    (onStoreChange) => {
      const handler = (e: StorageEvent) => {
        if (e.key === SIDEBAR_COLLAPSE_STORAGE_KEY) onStoreChange();
      };
      window.addEventListener("storage", handler);
      window.addEventListener("artha-sidebar-toggle", onStoreChange);
      return () => {
        window.removeEventListener("storage", handler);
        window.removeEventListener("artha-sidebar-toggle", onStoreChange);
      };
    },
    () => {
      try {
        return window.localStorage.getItem(SIDEBAR_COLLAPSE_STORAGE_KEY) === "true";
      } catch {
        return false;
      }
    },
    () => false
  );

  const toggleCollapsed = () => {
    try {
      window.localStorage.setItem(
        SIDEBAR_COLLAPSE_STORAGE_KEY,
        String(!collapsed)
      );
      window.dispatchEvent(new Event("artha-sidebar-toggle"));
    } catch {
      // Ignore storage access restrictions
    }
  };

  const navItems = React.useMemo(
    () => filterWorkspaceNavigation(accessContext),
    [accessContext]
  );

  const renderNavContent = (isCompact: boolean, onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b border-border px-4",
          isCompact ? "justify-center px-2" : "justify-between"
        )}
      >
        <Link
          href={isPreviewMode ? "/dev/ui" : "/"}
          className="rounded-md focus-visible:outline-none"
          onClick={onNavigate}
        >
          <BrandMark compact={isCompact} showProvisionalTag={!isCompact} />
        </Link>
        {!isCompact && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleCollapsed}
            aria-label="Collapse sidebar"
            className="hidden lg:inline-flex text-muted-foreground"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        )}
      </div>

      <nav
        aria-label="Workspace navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {GROUP_ORDER.map((group) => {
          const items = navItems.filter((item) => item.group === group);
          if (items.length === 0) return null;

          return (
            <div key={group} className="space-y-1">
              {!isCompact && (
                <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group}
                </p>
              )}
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = isNavItemActive(currentPath, item.href);
                  const baseClass = cn(
                    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
                    isCompact && "justify-center px-2",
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
                          title={isCompact ? item.label : undefined}
                          className={baseClass}
                        >
                          <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                          {!isCompact && (
                            <span className="truncate">{item.label}</span>
                          )}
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
                        title={
                          isCompact
                            ? `${item.label} (${item.plannedPhase ?? "Upcoming"})`
                            : undefined
                        }
                        className={cn(
                          baseClass,
                          !onSelectUnimplementedItem && "cursor-not-allowed opacity-70",
                          onSelectUnimplementedItem && "cursor-pointer"
                        )}
                      >
                        <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                        {!isCompact && (
                          <>
                            <span className="flex-1 truncate text-left">
                              {item.label}
                            </span>
                            {item.plannedPhase && (
                              <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {item.plannedPhase}
                              </span>
                            )}
                          </>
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

      {isCompact && (
        <div className="hidden border-t border-border p-2 lg:flex lg:justify-center">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleCollapsed}
            aria-label="Expand sidebar"
            className="text-muted-foreground"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </Button>
        </div>
      )}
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

      {/* Desktop Sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={cn(
          "hidden lg:flex lg:shrink-0 lg:flex-col border-r border-border bg-surface transition-[width] duration-200",
          collapsed ? "lg:w-[68px]" : "lg:w-64"
        )}
      >
        {renderNavContent(collapsed)}
      </aside>

      {/* Mobile Navigation Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
          {renderNavContent(false, () => setMobileOpen(false))}
        </SheetContent>
      </Sheet>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          breadcrumbs={breadcrumbs}
          organizationName={organizationName}
          professionalName={professionalName}
          userDisplayName={userDisplayName}
          userRoleLabel={userRoleLabel}
          onOpenMobileMenu={() => setMobileOpen(true)}
          actions={headerActions}
          isPreviewMode={isPreviewMode}
        />
        <main id="main-content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}


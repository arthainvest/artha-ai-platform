"use client";

import * as React from "react";
import {
  Bell,
  Building2,
  Menu,
  Search,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Breadcrumbs,
  type BreadcrumbItem,
} from "@/components/layout/breadcrumbs";
import { cn } from "@/lib/utils";

export interface AppHeaderProps {
  breadcrumbs: readonly BreadcrumbItem[];
  organizationName?: string;
  professionalName?: string;
  userDisplayName?: string;
  userRoleLabel?: string;
  onOpenMobileMenu: () => void;
  actions?: React.ReactNode;
  isPreviewMode?: boolean;
  className?: string;
}

function getInitials(name?: string): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function AppHeader({
  breadcrumbs,
  organizationName,
  professionalName,
  userDisplayName,
  userRoleLabel,
  onOpenMobileMenu,
  actions,
  isPreviewMode = false,
  className,
}: AppHeaderProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4 sm:px-6",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </Button>

        <Breadcrumbs items={breadcrumbs} />
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {actions}

        {isPreviewMode && (
          <Badge variant="warning" className="hidden sm:inline-flex">
            Dev Preview (Synthetic)
          </Badge>
        )}

        {organizationName && (
          <div className="hidden md:flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2.5 py-1 text-xs">
            <Building2
              className="h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="max-w-[160px] truncate font-medium text-foreground">
              {organizationName}
            </span>
            {professionalName && (
              <span className="text-muted-foreground truncate max-w-[120px]">
                · {professionalName}
              </span>
            )}
          </div>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled
              aria-label="Search (available in upcoming phase)"
              className="hidden sm:inline-flex"
            >
              <Search className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Global search is not enabled in F0</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled
              aria-label="Notifications (available in Phase F9)"
            >
              <Bell className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Notifications inbox arrives in F9</TooltipContent>
        </Tooltip>

        <div className="flex items-center gap-2 pl-1">
          <Avatar className="h-7 w-7">
            <AvatarFallback>{getInitials(userDisplayName)}</AvatarFallback>
          </Avatar>
          {userDisplayName && (
            <div className="hidden xl:flex flex-col leading-none">
              <span className="text-xs font-medium text-foreground">
                {userDisplayName}
              </span>
              {userRoleLabel && (
                <span className="text-[11px] text-muted-foreground">
                  {userRoleLabel}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}


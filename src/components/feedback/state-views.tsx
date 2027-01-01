import * as React from "react";
import {
  AlertCircle,
  Ban,
  FolderOpen,
  Lock,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface StateFrameProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
  role?: "status" | "alert";
}

function StateFrame({
  icon,
  title,
  description,
  action,
  className,
  role = "status",
}: StateFrameProps) {
  return (
    <div
      role={role}
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-border bg-surface px-6 py-10 text-center",
        className
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface-subtle text-muted-foreground">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action && <div className="mt-4 flex items-center gap-2">{action}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <StateFrame
      icon={<FolderOpen className="h-5 w-5" aria-hidden="true" />}
      title={title}
      description={description}
      action={action}
      className={className}
    />
  );
}

export function ErrorState({
  title = "Something went wrong",
  description = "We could not complete this request. Please try again.",
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <StateFrame
      role="alert"
      icon={<AlertCircle className="h-5 w-5 text-error" aria-hidden="true" />}
      title={title}
      description={description}
      action={
        onRetry ? (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Try again</span>
          </Button>
        ) : undefined
      }
      className={className}
    />
  );
}

export function LoadingState({
  rows = 3,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading content"
      className={cn(
        "space-y-3 rounded-lg border border-border bg-surface p-5",
        className
      )}
    >
      <Skeleton className="h-5 w-44" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-4 w-full" />
      ))}
    </div>
  );
}

export function ForbiddenState({
  title = "Access restricted",
  description = "Your current role or organization membership does not permit viewing this section.",
  action,
  className,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <StateFrame
      role="alert"
      icon={<Lock className="h-5 w-5 text-warning" aria-hidden="true" />}
      title={title}
      description={description}
      action={action}
      className={className}
    />
  );
}

export function FeatureUnavailableState({
  title = "Feature unavailable",
  description = "This capability is not enabled for your organization or is scheduled for an upcoming phase.",
  action,
  className,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <StateFrame
      icon={<Ban className="h-5 w-5" aria-hidden="true" />}
      title={title}
      description={description}
      action={action}
      className={className}
    />
  );
}

export function ProviderUnavailableState({
  title = "External service unavailable",
  description = "The backing service provider is not configured or is temporarily unreachable.",
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <StateFrame
      role="alert"
      icon={<WifiOff className="h-5 w-5 text-warning" aria-hidden="true" />}
      title={title}
      description={description}
      action={
        onRetry ? (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </Button>
        ) : undefined
      }
      className={className}
    />
  );
}


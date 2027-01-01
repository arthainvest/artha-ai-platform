import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "relative flex items-start gap-3 rounded-lg border px-4 py-3 text-sm",
  {
    variants: {
      variant: {
        neutral: "border-border bg-surface text-foreground",
        info: "border-info-border bg-info-subtle/60 text-foreground",
        success: "border-success-border bg-success-subtle/60 text-foreground",
        warning: "border-warning-border bg-warning-subtle/60 text-foreground",
        error: "border-error-border bg-error-subtle/60 text-foreground",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

const ALERT_ICONS = {
  neutral: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
} as const;

const ICON_COLORS = {
  neutral: "text-muted-foreground",
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  error: "text-error",
} as const;

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  title?: string;
}

export function Alert({
  className,
  variant = "neutral",
  title,
  children,
  ...props
}: AlertProps) {
  const key = variant ?? "neutral";
  const Icon = ALERT_ICONS[key];
  return (
    <div
      role={key === "error" || key === "warning" ? "alert" : "status"}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", ICON_COLORS[key])} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="text-sm font-medium leading-tight">{title}</p>}
        <div className="text-xs leading-relaxed text-foreground-secondary">
          {children}
        </div>
      </div>
    </div>
  );
}


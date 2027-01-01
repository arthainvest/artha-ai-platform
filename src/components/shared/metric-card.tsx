import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface MetricCardProps {
  label: string;
  value: string | number | null;
  helperText?: string;
  badge?: React.ReactNode;
  className?: string;
}

/**
 * Reusable metric card foundation. Uses tabular numerals for aligned numeric data
 * and gracefully renders "—" when a denominator is zero or value is null.
 */
export function MetricCard({
  label,
  value,
  helperText,
  badge,
  className,
}: MetricCardProps) {
  return (
    <Card className={cn("bg-surface", className)}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {badge}
        </div>
        <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground text-numeric">
          {value ?? "—"}
        </p>
        {helperText && (
          <p className="mt-1 text-caption truncate">{helperText}</p>
        )}
      </CardContent>
    </Card>
  );
}


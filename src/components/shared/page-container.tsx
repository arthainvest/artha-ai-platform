import * as React from "react";
import { cn } from "@/lib/utils";

export interface PageContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  maxWidth?: "default" | "narrow" | "wide" | "full";
}

const MAX_WIDTH_CLASSES = {
  narrow: "max-w-3xl",
  default: "max-w-6xl",
  wide: "max-w-7xl",
  full: "max-w-none",
} as const;

export function PageContainer({
  maxWidth = "default",
  className,
  children,
  ...props
}: PageContainerProps) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 py-6 sm:px-6 lg:px-8",
        MAX_WIDTH_CLASSES[maxWidth],
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}


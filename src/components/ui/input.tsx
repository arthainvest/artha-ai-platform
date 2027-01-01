import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          "flex h-9 w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-foreground transition-colors",
          "placeholder:text-muted-foreground",
          "hover:border-border-strong",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-1",
          "disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-foreground",
          "aria-[invalid=true]:border-error aria-[invalid=true]:focus-visible:ring-error",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";


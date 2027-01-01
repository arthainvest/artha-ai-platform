import * as React from "react";
import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          "flex min-h-[88px] w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground transition-colors",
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
Textarea.displayName = "Textarea";


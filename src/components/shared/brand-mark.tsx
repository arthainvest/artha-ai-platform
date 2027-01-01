import { BRAND_CONFIG } from "@/config/brand";
import { cn } from "@/lib/utils";

export interface BrandMarkProps {
  compact?: boolean;
  showProvisionalTag?: boolean;
  className?: string;
}

/**
 * Provisional geometric brand mark and wordmark driven by centralized BRAND_CONFIG.
 * Designed for easy replacement once the final public brand is approved.
 */
export function BrandMark({
  compact = false,
  showProvisionalTag = false,
  className,
}: BrandMarkProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12 3L4 19H8.2L12 11.2L15.8 19H20L12 3Z"
            fill="currentColor"
          />
          <rect
            x="9.5"
            y="14.5"
            width="5"
            height="2.2"
            rx="0.5"
            fill="currentColor"
            fillOpacity="0.85"
          />
        </svg>
      </span>
      {!compact && (
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-[15px] font-semibold tracking-tight text-foreground">
            {BRAND_CONFIG.displayName}
          </span>
          {showProvisionalTag && BRAND_CONFIG.isProvisional && (
            <span className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              Provisional
            </span>
          )}
        </div>
      )}
    </div>
  );
}


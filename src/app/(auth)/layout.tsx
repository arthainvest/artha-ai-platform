import * as React from "react";
import { BrandMark } from "@/components/shared/brand-mark";
import { BRAND_CONFIG } from "@/config/brand";

/**
 * Route group layout for authentication & organization selection flows (Phase F1).
 */
export default function AuthGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10 text-foreground">
      <div className="mb-6">
        <BrandMark showProvisionalTag />
      </div>
      <div className="w-full max-w-md">{children}</div>
      <p className="mt-8 text-center text-caption">
        {BRAND_CONFIG.company.legalName} · {BRAND_CONFIG.displayName}
      </p>
    </div>
  );
}


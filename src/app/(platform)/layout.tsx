import * as React from "react";

/**
 * Route group layout for Platform Administration & Governance (Phase F10).
 * Protected by server-side platform_admin / platform_reviewer checks.
 */
export default function PlatformGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}


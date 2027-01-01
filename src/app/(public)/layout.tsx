import * as React from "react";

/**
 * Route group layout for public Digital Trust Pages, Digital Cards,
 * and public appointment booking (Phases F3 & F7).
 */
export default function PublicGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-canvas text-foreground">{children}</div>
  );
}


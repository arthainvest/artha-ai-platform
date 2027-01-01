import * as React from "react";

/**
 * Route group layout for the authenticated Professional Workspace (Phases F1–F9).
 * Individual workspace segments compose WorkspaceShell with verified server/auth context.
 */
export default function WorkspaceGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}


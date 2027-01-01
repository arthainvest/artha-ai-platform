import * as React from "react";
import { notFound } from "next/navigation";
import { isDevPreviewEnabled } from "@/lib/dev/fixtures";

/**
 * Server-enforced development-only layout guard.
 * Returns 404 in production and test environments.
 */
export default function DevUiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isDevPreviewEnabled()) {
    notFound();
  }

  return <>{children}</>;
}


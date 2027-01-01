"use client";

import { Toaster as SonnerToaster } from "sonner";

/**
 * Application toast notification host using Sonner, styled to match
 * the light-mode semantic token palette.
 */
export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      toastOptions={{
        style: {
          background: "var(--surface)",
          color: "var(--foreground)",
          border: "1px solid var(--border)",
          fontSize: "0.875rem",
        },
      }}
    />
  );
}


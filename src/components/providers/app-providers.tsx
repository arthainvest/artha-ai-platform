"use client";

import * as React from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { createAppQueryClient } from "@/lib/query/client";

export interface AppProvidersProps {
  children: React.ReactNode;
  clerkPublishableKey?: string;
}

/**
 * Root client provider composition:
 * - ClerkProvider (mounted when publishable key is configured)
 * - TanStack QueryClientProvider (stable per-mount instance)
 * - Radix TooltipProvider
 * - Sonner Toaster
 */
export function AppProviders({
  children,
  clerkPublishableKey,
}: AppProvidersProps) {
  const [queryClient] = React.useState(() => createAppQueryClient());

  const coreProviders = (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={250}>
        {children}
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );

  if (clerkPublishableKey) {
    return (
      <ClerkProvider publishableKey={clerkPublishableKey}>
        {coreProviders}
      </ClerkProvider>
    );
  }

  return coreProviders;
}


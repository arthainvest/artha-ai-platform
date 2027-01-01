"use client";

import { useEffect } from "react";
import { PageContainer } from "@/components/shared/page-container";
import { ErrorState } from "@/components/feedback/state-views";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application boundary error:", error.digest ?? "no-digest");
  }, [error]);

  return (
    <PageContainer maxWidth="narrow" className="py-16">
      <ErrorState
        title="We ran into an unexpected problem"
        description="Please try reloading this view. If the issue persists, contact support."
        onRetry={reset}
      />
    </PageContainer>
  );
}


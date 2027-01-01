import Link from "next/link";
import { PageContainer } from "@/components/shared/page-container";
import { EmptyState } from "@/components/feedback/state-views";
import { Button } from "@/components/ui/button";

export default function RootNotFound() {
  return (
    <PageContainer maxWidth="narrow" className="py-16">
      <EmptyState
        title="Page not found"
        description="The page you requested does not exist or is not available in the current phase."
        action={
          <Button asChild variant="secondary" size="sm">
            <Link href="/">Return home</Link>
          </Button>
        }
      />
    </PageContainer>
  );
}


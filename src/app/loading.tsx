import { PageContainer } from "@/components/shared/page-container";
import { LoadingState } from "@/components/feedback/state-views";

export default function RootLoading() {
  return (
    <PageContainer maxWidth="default" className="py-10">
      <LoadingState rows={4} />
    </PageContainer>
  );
}


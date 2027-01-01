import { notFound } from "next/navigation";
import { getDevPreviewData, isDevPreviewEnabled } from "@/lib/dev/fixtures";
import { ComponentShowcase } from "@/components/dev/component-showcase";

export default function DevUiPage() {
  if (!isDevPreviewEnabled()) {
    notFound();
  }
  const data = getDevPreviewData();
  return <ComponentShowcase data={data} />;
}


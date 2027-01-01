import { notFound } from "next/navigation";
import { getDevPreviewData, isDevPreviewEnabled } from "@/lib/dev/fixtures";
import { WorkspacePreview } from "@/components/dev/workspace-preview";

export default function DevUiWorkspacePage() {
  if (!isDevPreviewEnabled()) {
    notFound();
  }
  const data = getDevPreviewData();
  return <WorkspacePreview data={data} />;
}


import { Suspense } from "react";
import { PortalView } from "@/components/PortalView";

async function PortalSlot({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PortalView contractId={id} />;
}

export default function PortalPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main style={{ margin: "40px auto", maxWidth: 960 }}><p className="muted">Loading Buyer Pre-Invoice Portal…</p></main>}>
      <PortalSlot params={params} />
    </Suspense>
  );
}

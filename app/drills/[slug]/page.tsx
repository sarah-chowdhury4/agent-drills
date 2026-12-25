import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingRings } from "../../loading-rings";
import { DrillPlayer } from "../drill-player";

export const metadata: Metadata = { title: "Drill · AgentDrills" };

async function DrillFromParams({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <DrillPlayer slug={slug} />;
}

export default function DrillPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <main className="flex-1">
      <Suspense fallback={<LoadingRings label="Loading the drill" />}>
        <DrillFromParams params={params} />
      </Suspense>
    </main>
  );
}

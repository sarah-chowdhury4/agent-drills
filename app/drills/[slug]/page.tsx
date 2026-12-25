import type { Metadata } from "next";
import { Suspense } from "react";
import { DrillPlayer } from "../drill-player";

export const metadata: Metadata = { title: "Drill · AgentDrills" };

async function DrillFromParams({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <DrillPlayer slug={slug} />;
}

export default function DrillPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
      <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">Loading the drill…</p>}>
        <DrillFromParams params={params} />
      </Suspense>
    </main>
  );
}

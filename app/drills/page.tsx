import type { Metadata } from "next";
import { Suspense } from "react";
import { DrillList } from "./drill-list";

export const metadata: Metadata = { title: "Drills · AgentDrills" };

export default function DrillsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
      <h1 className="mb-4 text-2xl font-semibold">Drills</h1>
      {/* The list reads the chosen tab from the address, which only the browser knows. */}
      <Suspense fallback={<p className="text-zinc-500">Loading drills…</p>}>
        <DrillList />
      </Suspense>
    </main>
  );
}

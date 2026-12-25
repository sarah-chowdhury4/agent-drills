import type { Metadata } from "next";
import { Suspense } from "react";
import { MyProgress } from "../solved-count";
import { DrillList } from "./drill-list";

export const metadata: Metadata = { title: "Drills · AgentDrills" };

export default function DrillsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
      <div className="mb-2 flex min-h-20 flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Drills</h1>
        {/* Signed-out visitors get the list's own note about signing in. */}
        <MyProgress />
      </div>
      {/* The list reads the chosen tab from the address, which only the browser knows. */}
      <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">Loading drills…</p>}>
        <DrillList />
      </Suspense>
    </main>
  );
}

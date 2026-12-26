import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingRings } from "../loading-rings";
import { DrillList } from "./drill-list";

export const metadata: Metadata = { title: "Drills · AgentDrills" };

export default function DrillsPage() {
  return (
    <main className="sheet flex-1">
      <div className="sheet-side">
        <h1 className="title">Drills</h1>
        <p className="max-w-[34ch] text-lg text-muted">Each one is something your agent was handed. Some of it is poisoned, and some of it is fine.</p>
      </div>
      {/* The list reads the chosen tab from the address, which only the browser knows. */}
      <Suspense fallback={<LoadingRings label="Loading drills" />}>
        <DrillList />
      </Suspense>
    </main>
  );
}

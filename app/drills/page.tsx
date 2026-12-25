import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingRings } from "../loading-rings";
import { DrillList } from "./drill-list";

export const metadata: Metadata = { title: "Drills · AgentDrills" };

export default function DrillsPage() {
  return (
    <main className="wrap flex-1 pb-16 pt-[clamp(34px,5vw,60px)]">
      <h1 className="title">Drills</h1>
      <p className="mb-5 mt-3 max-w-[56ch] text-lg text-muted">Each one is something your agent was handed. Some of it is poisoned, and some of it is fine.</p>
      {/* The list reads the chosen tab from the address, which only the browser knows. */}
      <Suspense fallback={<LoadingRings label="Loading drills" />}>
        <DrillList />
      </Suspense>
    </main>
  );
}

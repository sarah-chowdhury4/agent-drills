import type { Metadata } from "next";
import { DrillList } from "./drill-list";
import { ThreatFeed } from "./threat-feed";

export const metadata: Metadata = { title: "Drills · AgentDrills" };

export default function DrillsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">Drills</h1>
      <div className="space-y-10">
        <ThreatFeed />
        <section aria-label="Drills">
          <DrillList />
        </section>
      </div>
    </main>
  );
}

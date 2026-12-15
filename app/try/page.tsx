import type { Metadata } from "next";
import { DrillPlayer } from "../drills/drill-player";

export const metadata: Metadata = { title: "Try a drill · AgentDrills" };

/** The sample (hero) drill: playable without an account, and nothing is saved for guests. */
export default function TryPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
      <DrillPlayer hero />
    </main>
  );
}

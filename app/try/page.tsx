import type { Metadata } from "next";
import { DrillPlayer } from "../drills/drill-player";

export const metadata: Metadata = { title: "Try a drill · AgentDrills" };

/** The sample (hero) drill: playable without an account, and nothing is saved for guests. */
export default function TryPage() {
  return (
    <main className="wrap flex-1 pb-16 pt-[clamp(28px,4vw,50px)]">
      <DrillPlayer hero />
    </main>
  );
}

import type { Metadata } from "next";
import { StudyFlow } from "./study-flow";

export const metadata: Metadata = { title: "The study · AgentDrills", robots: { index: false } };

export default function StudyPage() {
  return (
    <main className="wrap flex-1 pb-16 pt-[clamp(28px,4vw,50px)]">
      <StudyFlow />
    </main>
  );
}

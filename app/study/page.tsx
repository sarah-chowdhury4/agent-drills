import type { Metadata } from "next";
import { StudyFlow } from "./study-flow";

export const metadata: Metadata = { title: "The study · AgentDrills", robots: { index: false } };

export default function StudyPage() {
  return (
    <main className="flex-1">
      <StudyFlow />
    </main>
  );
}

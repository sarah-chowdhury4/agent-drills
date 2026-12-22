import type { Metadata } from "next";
import { StudyFlow } from "./study-flow";

export const metadata: Metadata = { title: "The study · AgentDrills", robots: { index: false } };

export default function StudyPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
      <StudyFlow />
    </main>
  );
}

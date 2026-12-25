import type { Metadata } from "next";
import { EditorQueue } from "./editor-queue";
import { StudySwitch } from "./study-switch";

export const metadata: Metadata = { title: "Review queue · AgentDrills", robots: { index: false } };

export default function EditorPage() {
  return (
    <main className="wrap flex-1 pb-16 pt-[clamp(28px,4vw,50px)]">
      <h1 className="mb-6 title-sm">Review queue</h1>
      <StudySwitch />
      <EditorQueue />
    </main>
  );
}

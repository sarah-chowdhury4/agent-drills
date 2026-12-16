import type { Metadata } from "next";
import { EditorQueue } from "./editor-queue";

export const metadata: Metadata = { title: "Review queue · AgentDrills", robots: { index: false } };

export default function EditorPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">Review queue</h1>
      <EditorQueue />
    </main>
  );
}

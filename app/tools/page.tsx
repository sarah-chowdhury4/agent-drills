import type { Metadata } from "next";
import { ToolPicker } from "./tool-picker";

export const metadata: Metadata = { title: "Your tools · AgentDrills" };

export default function ToolsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
      <ToolPicker />
    </main>
  );
}

import type { Metadata } from "next";
import { ToolPicker } from "./tool-picker";

export const metadata: Metadata = { title: "Your tools · AgentDrills" };

export default function ToolsPage() {
  return (
    <main className="flex-1">
      <ToolPicker />
    </main>
  );
}

import type { Metadata } from "next";
import { ToolPicker } from "./tool-picker";

export const metadata: Metadata = { title: "Your tools · AgentDrills" };

export default function ToolsPage() {
  return (
    <main className="wrap flex-1 pb-16 pt-[clamp(34px,5vw,60px)]">
      <ToolPicker />
    </main>
  );
}

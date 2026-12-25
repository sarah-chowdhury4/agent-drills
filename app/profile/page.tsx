import type { Metadata } from "next";
import { ProgressView } from "./progress-view";

export const metadata: Metadata = { title: "Your profile · AgentDrills", robots: { index: false } };

export default function ProfilePage() {
  return (
    <main className="wrap flex-1 pb-16 pt-[clamp(34px,5vw,64px)]">
      <ProgressView />
    </main>
  );
}

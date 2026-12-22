import type { Metadata } from "next";
import { ProgressView } from "./progress-view";

export const metadata: Metadata = { title: "Your progress · AgentDrills", robots: { index: false } };

export default function ProfilePage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
      <ProgressView />
    </main>
  );
}

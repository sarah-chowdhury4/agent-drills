import type { Metadata } from "next";
import { ProgressView } from "./progress-view";

export const metadata: Metadata = { title: "Your profile · AgentDrills", robots: { index: false } };

export default function ProfilePage() {
  return <ProgressView />;
}

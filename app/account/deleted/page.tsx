import type { Metadata } from "next";
import Link from "next/link";
import { SplitPage } from "../../split";

export const metadata: Metadata = { title: "Account deleted · AgentDrills", robots: { index: false } };

export default function AccountDeletedPage() {
  return (
    <SplitPage>
      <h1 className="title-sm">Your account is deleted</h1>
      <p>You&apos;ve been signed out everywhere. You can still play the sample drill, or sign up again with the same email.</p>
      <Link href="/" className="link inline-flex min-h-11 items-center">
        Back to AgentDrills
      </Link>
    </SplitPage>
  );
}

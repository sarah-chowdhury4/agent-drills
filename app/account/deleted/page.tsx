import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Account deleted · AgentDrills", robots: { index: false } };

export default function AccountDeletedPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold">Your account is deleted</h1>
      <p>You&apos;ve been signed out everywhere. You can still play the sample drill, or sign up again with the same email.</p>
      <Link href="/" className="link self-start">
        Back to AgentDrills
      </Link>
    </main>
  );
}

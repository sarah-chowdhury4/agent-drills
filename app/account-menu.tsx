"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { backend } from "@/lib/backend";
import { announceAuthChange, useSession } from "@/lib/use-session";

export function AccountMenu() {
  const session = useSession();
  const router = useRouter();

  if (session.status === "loading") {
    return <span className="text-sm text-zinc-500">Checking sign-in…</span>;
  }
  if (session.status === "signed-in") {
    return (
      <div className="flex items-center gap-3 text-sm">
        <Link href="/profile" className="link-nav">
          Progress
        </Link>
        {session.role === "editor" && (
          <Link href="/editor" className="link-nav">
            Review
          </Link>
        )}
        {!session.emailVerified && (
          <Link href="/account" className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Verify email
          </Link>
        )}
        <Link href="/account" className="link-nav sm:hidden">
          Account
        </Link>
        <Link href="/account" className="link-nav hidden sm:inline" title="Your account">
          {session.email}
          {session.role === "editor" ? " (editor)" : ""}
        </Link>
        <button
          type="button"
          className="btn-quiet shrink-0 whitespace-nowrap px-3 py-1"
          onClick={async () => {
            await backend().auth.signOut();
            announceAuthChange();
            router.push("/");
          }}
        >
          Sign out
        </button>
      </div>
    );
  }
  return (
    <Link href="/sign-in" className="btn-quiet px-3 py-1 text-sm">
      Sign in
    </Link>
  );
}

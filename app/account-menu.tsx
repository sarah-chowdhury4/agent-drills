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
        <Link href="/profile" className="hover:underline">
          Progress
        </Link>
        {session.role === "editor" && (
          <Link href="/editor" className="hover:underline">
            Review
          </Link>
        )}
        {!session.emailVerified && (
          <Link href="/account" className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Verify email
          </Link>
        )}
        <Link href="/account" className="text-zinc-600 hover:underline sm:hidden dark:text-zinc-400">
          Account
        </Link>
        <Link href="/account" className="hidden text-zinc-600 hover:underline sm:inline dark:text-zinc-400" title="Your account">
          {session.email}
          {session.role === "editor" ? " (editor)" : ""}
        </Link>
        <button
          type="button"
          className="shrink-0 whitespace-nowrap rounded-md border border-zinc-300 px-3 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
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
    <Link href="/sign-in" className="rounded-md border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900">
      Sign in
    </Link>
  );
}

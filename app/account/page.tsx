"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { backend } from "@/lib/backend";
import { announceAuthChange, useSession } from "@/lib/use-session";

const RESEND_ERRORS: Record<string, string> = {
  over_request_rate_limit: "Too many requests. Wait a minute and try again.",
};

/** Account page: who you're signed in as, whether your email is verified, and a way to verify it. */
export default function AccountPage() {
  const session = useSession();
  const router = useRouter();
  const [sent, setSent] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  if (session.status === "loading") {
    return <main className="mx-auto w-full max-w-lg px-6 py-16 text-sm text-zinc-500">Loading your account…</main>;
  }
  if (session.status === "error") {
    return <main className="mx-auto w-full max-w-lg px-6 py-16 text-sm text-red-700">{session.message}</main>;
  }
  if (session.status === "signed-out") {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-6 py-16">
        <h1 className="text-2xl font-semibold">Your account</h1>
        <p className="text-sm">You&apos;re not signed in.</p>
        <Link href="/sign-in" className="self-start underline underline-offset-4">
          Sign in
        </Link>
      </main>
    );
  }

  async function sendLink(email: string) {
    setError(null);
    setSent("sending");
    // The link brings the person back here, where the status then shows as verified.
    const result = await backend().auth.resendVerificationEmail({
      email,
      callbackURL: `${window.location.origin}/account`,
    });
    if (result.error) {
      setSent("idle");
      setError(RESEND_ERRORS[result.error.code ?? ""] ?? "We couldn't send the link. Try again.");
    } else {
      setSent("sent");
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">Your account</h1>
      <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-3 text-sm">
        <dt className="text-zinc-500">Email</dt>
        <dd>{session.email}</dd>
        <dt className="text-zinc-500">Email status</dt>
        <dd>
          {session.emailVerified ? (
            <span className="text-green-800 dark:text-green-300">Verified</span>
          ) : (
            <span className="text-amber-800 dark:text-amber-300">Not verified yet</span>
          )}
        </dd>
        <dt className="text-zinc-500">Role</dt>
        <dd>{session.role === "editor" ? "Editor" : "Player"}</dd>
      </dl>

      {!session.emailVerified && (
        <section className="flex flex-col gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950">
          <p>
            Verify your email so we know this address is yours. We&apos;ll send a link to <strong>{session.email}</strong>; open
            it and you&apos;ll come back here.
          </p>
          <button
            type="button"
            disabled={sent === "sending"}
            onClick={() => sendLink(session.email)}
            className="self-start rounded-md bg-zinc-900 px-3 py-1.5 font-medium text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {sent === "sending" ? "Sending…" : sent === "sent" ? "Send it again" : "Send verification link"}
          </button>
          {sent === "sent" && <p>Sent. It can take a minute to arrive; check spam if you don&apos;t see it.</p>}
          {error && (
            <p role="alert" className="text-red-800 dark:text-red-300">
              {error}
            </p>
          )}
        </section>
      )}

      <button
        type="button"
        className="self-start rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        onClick={async () => {
          await backend().auth.signOut();
          announceAuthChange();
          router.push("/");
        }}
      >
        Sign out
      </button>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { CODE_ERRORS, sendVerifyCode, verifyEmail } from "@/lib/email-codes";
import { CodeInput, codeFrom } from "@/app/code-input";
import { announceAuthChange, useSession } from "@/lib/use-session";
import { ChangePassword } from "./change-password";
import { DeleteAccount } from "./delete-account";

/** Account settings: your email and verifying it, changing your password, and deleting your account. */
export default function AccountPage() {
  const session = useSession();
  const [sent, setSent] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  if (session.status === "loading") {
    return <main className="mx-auto w-full max-w-lg px-6 py-16 text-sm text-zinc-500 dark:text-zinc-400">Loading your account…</main>;
  }
  if (session.status === "error") {
    return <main className="mx-auto w-full max-w-lg px-6 py-16 text-sm text-red-700">{session.message}</main>;
  }
  if (session.status === "signed-out") {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-6 py-16">
        <h1 className="text-2xl font-semibold">Account settings</h1>
        <p className="text-sm">You&apos;re not signed in.</p>
        <Link href="/sign-in" className="link self-start">
          Sign in
        </Link>
      </main>
    );
  }

  async function sendCode(email: string) {
    setError(null);
    setSent("sending");
    const result = await sendVerifyCode(email).catch(() => ({ error: "UNREACHABLE" }));
    setSent(result.error ? "idle" : "sent");
    if (result.error) setError(CODE_ERRORS[result.error] ?? "We couldn't send the code. Try again.");
  }

  async function verify(event: React.FormEvent<HTMLFormElement>, email: string) {
    event.preventDefault();
    setError(null);
    const code = codeFrom(new FormData(event.currentTarget));
    const result = await verifyEmail(email, code).catch(() => ({ error: "UNREACHABLE" }));
    if (result.error) setError(CODE_ERRORS[result.error] ?? "We couldn't check the code. Try again.");
    else announceAuthChange();
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-8 px-6 py-16">
      <h1 className="text-2xl font-semibold">Account settings</h1>
      <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-3 text-sm">
        <dt className="text-zinc-500 dark:text-zinc-400">Email</dt>
        <dd className="break-all">{session.email}</dd>
        <dt className="text-zinc-500 dark:text-zinc-400">Email status</dt>
        <dd>
          {session.emailVerified ? (
            <span className="text-green-800 dark:text-green-300">Verified</span>
          ) : (
            <span className="text-amber-800 dark:text-amber-300">Not verified yet</span>
          )}
        </dd>
        <dt className="text-zinc-500 dark:text-zinc-400">Role</dt>
        <dd>{session.role === "editor" ? "Editor" : "Player"}</dd>
      </dl>

      {!session.emailVerified && (
        <section className="flex flex-col gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950">
          <p>
            Verify your email so we know this address is yours. We&apos;ll send a 6-digit code to <strong>{session.email}</strong>.
          </p>
          <button
            type="button"
            disabled={sent === "sending"}
            onClick={() => sendCode(session.email)}
            className="btn self-start px-3 py-1.5"
          >
            {sent === "sending" ? "Sending…" : sent === "sent" ? "Send it again" : "Send a code"}
          </button>
          {sent === "sent" && (
            <form onSubmit={(event) => verify(event, session.email)} className="flex flex-col items-start gap-3">
              <p>Sent. It can take a minute to arrive; check spam if you don&apos;t see it.</p>
              <CodeInput />
              <button type="submit" className="btn px-3 py-1.5">
                Verify email
              </button>
            </form>
          )}
          {error && (
            <p role="alert" className="text-red-800 dark:text-red-300">
              {error}
            </p>
          )}
        </section>
      )}

      <ChangePassword />

      {session.role !== "editor" && <DeleteAccount userId={session.userId} email={session.email} />}
    </main>
  );
}

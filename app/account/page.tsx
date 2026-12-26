"use client";

import Link from "next/link";
import { useState } from "react";
import { CODE_ERRORS, sendVerifyCode, verifyEmail } from "@/lib/email-codes";
import { CodeInput, codeFrom } from "@/app/code-input";
import { announceAuthChange, useSession } from "@/lib/use-session";
import { ChangePassword } from "./change-password";
import { DeleteAccount } from "./delete-account";
import { LoadingRings } from "../loading-rings";
import { SplitPage } from "../split";

/** Account settings: your email and verifying it, changing your password, and deleting your account. */
export default function AccountPage() {
  const session = useSession();
  const [sent, setSent] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  if (session.status === "loading") {
    return <LoadingRings label="Loading your account" />;
  }
  if (session.status === "error") {
    return <main className="wrap clear pb-16 text-rose-700 dark:text-rose-400">{session.message}</main>;
  }
  if (session.status === "signed-out") {
    return (
      <SplitPage>
        <h1 className="title-sm">Account settings</h1>
        <p>You&apos;re not signed in.</p>
        <Link href="/sign-in" className="link inline-flex min-h-11 items-center">
          Sign in
        </Link>
      </SplitPage>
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
    <main className="sheet flex-1">
      <div className="sheet-side">
        <h1 className="title-sm">Account settings</h1>
      </div>
      <div className="flex max-w-xl flex-col gap-10 min-[861px]:pt-2">
        <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-3">
          <dt className="text-muted">Email</dt>
          <dd className="break-all">{session.email}</dd>
          <dt className="text-muted">Email status</dt>
          <dd>
            {session.emailVerified ? (
              <span className="text-go">Verified</span>
            ) : (
              <span className="font-medium">Not verified yet</span>
            )}
          </dd>
          <dt className="text-muted">Role</dt>
          <dd>{session.role === "editor" ? "Editor" : "Player"}</dd>
        </dl>

        {!session.emailVerified && (
          <section className="flex flex-col gap-3 rounded-md border border-line bg-paper p-5">
            <p>
              Verify your email so we know this address is yours. We&apos;ll send a 6-digit code to <strong>{session.email}</strong>.
            </p>
            <button
              type="button"
              disabled={sent === "sending"}
              onClick={() => sendCode(session.email)}
              className="btn btn-sm self-start"
            >
              {sent === "sending" ? "Sending…" : sent === "sent" ? "Send it again" : "Send a code"}
            </button>
            {sent === "sent" && (
              <form onSubmit={(event) => verify(event, session.email)} className="flex flex-col items-start gap-3">
                <p>Sent. It can take a minute to arrive; check spam if you don&apos;t see it.</p>
                <CodeInput />
                <button type="submit" className="btn btn-sm">
                  Verify email
                </button>
              </form>
            )}
            {error && (
              <p role="alert" className="text-rose-700 dark:text-rose-400">
                {error}
              </p>
            )}
          </section>
        )}

        <ChangePassword />

        {session.role !== "editor" && <DeleteAccount userId={session.userId} email={session.email} />}
      </div>
    </main>
  );
}

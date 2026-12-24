"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { backend } from "@/lib/backend";
import { nextPathFrom } from "@/lib/next-path";

const noSubscribe = () => () => {};

const MESSAGES: Record<string, string> = {
  INVALID_TOKEN: "This link has expired or was already used. Ask for a new one from the sign-in page.",
  TOKEN_EXPIRED: "This link has expired. Ask for a new one from the sign-in page.",
  PASSWORD_TOO_SHORT: "Use a password of at least 10 characters.",
  PASSWORD_TOO_LONG: "That password is too long. Use a shorter one.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
};

const INPUT = "rounded-md border border-zinc-300 px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-950";

/** Where the emailed "Reset your password" link lands, with ?token= (and ?next=, to carry on afterwards). */
export default function ResetPasswordPage() {
  // Read in the browser only; null while rendering on the server.
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const token = search === null ? null : new URLSearchParams(search).get("token");
  const next = search ? nextPathFrom(search) : null;
  const signIn = next ? `/sign-in?next=${next}` : "/sign-in";

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("password") ?? "");
    if (newPassword !== String(form.get("repeat") ?? "")) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error } = await backend().auth.resetPassword({ token, newPassword });
      if (error) setError(MESSAGES[error.code ?? ""] ?? "We couldn't change your password. Try again.");
      else setDone(true);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">{done ? "Password changed" : "Choose a new password"}</h1>
      {done ? (
        <>
          <p className="text-sm text-zinc-700 dark:text-zinc-300">Sign in with your new password{next === "/study" ? " to carry on with the study" : ""}.</p>
          <Link href={signIn} className="btn self-start">
            Sign in
          </Link>
        </>
      ) : search !== null && !token ? (
        <>
          <p className="text-sm text-zinc-700 dark:text-zinc-300">Open this page from the link in the password email. To get one, choose “Forgot password?” when signing in.</p>
          <Link href={signIn} className="link self-start">
            Go to sign in
          </Link>
        </>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm">
            New password
            <input name="password" type="password" autoComplete="new-password" minLength={10} required className={INPUT} />
            <span className="text-xs text-zinc-500">At least 10 characters.</span>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            New password again
            <input name="repeat" type="password" autoComplete="new-password" minLength={10} required className={INPUT} />
          </label>
          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy || !token} className="btn">
            {busy ? "Please wait…" : "Change password"}
          </button>
          <Link href={signIn} className="link text-sm">
            Back to sign in
          </Link>
        </form>
      )}
    </main>
  );
}

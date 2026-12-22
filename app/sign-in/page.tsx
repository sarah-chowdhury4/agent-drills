"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { backend, ensureProfile } from "@/lib/backend";
import Link from "next/link";
import { announceAuthChange, useSession } from "@/lib/use-session";

/** Where to go after signing in: ?next= when it is a path on this site, else the home page. */
function nextPath(): string {
  return nextPathFrom(window.location.search) ?? "/";
}

function nextPathFrom(search: string): string | null {
  const next = new URLSearchParams(search).get("next");
  return next && /^\/(?!\/)[A-Za-z0-9/_-]*$/.test(next) ? next : null;
}

const noSubscribe = () => () => {};

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match an account.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "An account with this email already exists. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use a password of at least 10 characters.",
  INVALID_EMAIL: "Enter a valid email address.",
  EMAIL_NOT_VERIFIED: "Verify your email first: open the link we sent you. We've just sent a new one.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
};

function friendly(code: string | undefined): string {
  return (code && MESSAGES[code]) || "Something went wrong. Try again.";
}

export default function SignInPage() {
  const router = useRouter();
  const session = useSession();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set after sign-up (or an unverified sign-in): the address waiting for its verification link.
  const [pending, setPending] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  // ?next= to continue to; read from the URL in the browser only (empty while rendering on the server).
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
  const next = search ? nextPathFrom(search) : null;

  // The emailed link brings the person back here to sign in.
  // The emailed link comes back here with the same ?next=, so a new account still lands where it was going.
  const callbackURL = () => `${window.location.origin}/sign-in${window.location.search}`;

  async function resend() {
    if (!pending) return;
    setResent(false);
    const result = await backend().auth.resendVerificationEmail({ email: pending, callbackURL: callbackURL() });
    if (result.error) setError(friendly(result.error.code));
    else setResent(true);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError(null);
    try {
      const auth = backend().auth;
      const result =
        mode === "sign-up"
          ? await auth.signUp.email({ email, password, name: email.split("@")[0], callbackURL: callbackURL() })
          : await auth.signIn.email({ email, password });
      if (result.error) {
        if (result.error.code === "EMAIL_NOT_VERIFIED") setPending(email);
        setError(friendly(result.error.code));
        return;
      }
      const { data } = await auth.getSession();
      // Only a session for the address just entered counts: someone already signed in as another
      // account keeps that session after signing up a new one.
      const sessionUser = data?.session?.user;
      const userId = sessionUser?.email?.toLowerCase() === email.toLowerCase() ? sessionUser.id : undefined;
      if (mode === "sign-up" && !userId) {
        // Verification is required: sign-up creates the account but no session until the link is opened.
        setPending(email);
        return;
      }
      if (userId) {
        const profile = await ensureProfile(userId);
        if ("error" in profile) {
          setError("You're signed in, but we couldn't create your profile. Reload to try again.");
          return;
        }
      }
      announceAuthChange();
      router.push(nextPath());
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const isSignUp = mode === "sign-up";
  if (session.status === "signed-in" && !pending && !busy) {
    return (
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-6 py-16">
        <h1 className="text-2xl font-semibold">You&apos;re signed in</h1>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Signed in as <strong>{session.email}</strong>.
          {!session.emailVerified && " Your email isn't verified yet."}
        </p>
        <div className="flex gap-4 text-sm">
          {next && (
            <Link href={next} className="font-medium underline underline-offset-4">
              Continue
            </Link>
          )}
          <Link href="/drills" className="underline underline-offset-4">
            Go to drills
          </Link>
          <Link href="/account" className="underline underline-offset-4">
            {session.emailVerified ? "Your account" : "Verify your email"}
          </Link>
        </div>
      </main>
    );
  }
  if (pending && !error) {
    return (
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-6 py-16">
        <h1 className="text-2xl font-semibold">Check your email</h1>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          We sent a link to <strong>{pending}</strong>. Open it to verify your address, then sign in.
        </p>
        {resent && <p className="text-sm text-zinc-600 dark:text-zinc-400">Sent again. It can take a minute to arrive.</p>}
        <button type="button" onClick={resend} className="self-start text-sm underline underline-offset-4">
          Send the link again
        </button>
        <button
          type="button"
          onClick={() => {
            setPending(null);
            setMode("sign-in");
          }}
          className="self-start text-sm underline underline-offset-4"
        >
          Back to sign in
        </button>
      </main>
    );
  }
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold">{isSignUp ? "Create an account" : "Sign in"}</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate={false}>
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-950"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input
            name="password"
            type="password"
            autoComplete={isSignUp ? "new-password" : "current-password"}
            minLength={10}
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-950"
          />
          {isSignUp && <span className="text-xs text-zinc-500">At least 10 characters.</span>}
        </label>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          {busy ? "Please wait…" : isSignUp ? "Create account" : "Sign in"}
        </button>
      </form>
      <button
        type="button"
        className="text-sm text-zinc-600 underline underline-offset-4 dark:text-zinc-400"
        onClick={() => {
          setMode(isSignUp ? "sign-in" : "sign-up");
          setError(null);
        }}
      >
        {isSignUp ? "Already have an account? Sign in" : "New here? Create an account"}
      </button>
    </main>
  );
}

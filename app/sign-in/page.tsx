"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { backend, ensureProfile } from "@/lib/backend";
import { nextPathFrom } from "@/lib/next-path";
import Link from "next/link";
import { CODE_ERRORS, resetPassword, sendResetCode, sendVerifyCode, verifyEmail } from "@/lib/email-codes";
import { CodeInput, codeFrom } from "@/app/code-input";
import { announceAuthChange, useSession } from "@/lib/use-session";
import { SplitPage } from "../split";

/** Where to go after signing in: ?next= when it is a path on this site, else the home page. */
function nextPath(): string {
  return nextPathFrom(window.location.search) ?? "/";
}

const noSubscribe = () => () => {};

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match an account.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "An account with this email already exists. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use a password of at least 10 characters.",
  INVALID_EMAIL: "Enter a valid email address.",
  ...CODE_ERRORS,
};

const UNREACHABLE = "We couldn't reach the server. Check your connection and try again.";
const INPUT = "field";

function friendly(code: string | undefined): string {
  return (code && MESSAGES[code]) || "Something went wrong. Try again.";
}

export default function SignInPage() {
  const router = useRouter();
  const session = useSession();
  const [mode, setMode] = useState<"sign-in" | "sign-up" | "forgot">("sign-in");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set while waiting for an emailed code. The password is kept in memory only, to sign in once the code is right.
  const [waiting, setWaiting] = useState<{ for: "verify"; email: string; password: string } | { for: "reset"; email: string } | null>(null);
  const [resent, setResent] = useState(false);
  // ?next= to continue to; read from the URL in the browser only (empty while rendering on the server).
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
  const next = search ? nextPathFrom(search) : null;

  async function resend() {
    if (!waiting) return;
    setResent(false);
    setError(null);
    try {
      const { error } = await (waiting.for === "verify" ? sendVerifyCode : sendResetCode)(waiting.email);
      if (error) setError(friendly(error));
      else setResent(true);
    } catch {
      setError(UNREACHABLE);
    }
  }

  /** Signs in and goes on to ?next=. An address that still needs its code gets one, and the code form. */
  async function signIn(email: string, password: string) {
    const { error } = await backend().auth.signIn.email({ email, password });
    if (error?.code === "EMAIL_NOT_VERIFIED") return askForCode(email, password);
    if (error) {
      setWaiting(null);
      setMode("sign-in");
      return setError(friendly(error.code));
    }
    const { data } = await backend().auth.getSession();
    const userId = data?.session?.user?.id;
    if (!userId) return setError(friendly(undefined));
    const profile = await ensureProfile(userId);
    if ("error" in profile) return setError("You're signed in, but we couldn't create your profile. Reload to try again.");
    // This page stays in memory after moving on, so clear the forms and the password with them.
    setWaiting(null);
    setMode("sign-in");
    announceAuthChange();
    router.push(nextPath());
  }

  async function askForCode(email: string, password: string) {
    const { error } = await sendVerifyCode(email);
    setResent(false);
    setWaiting({ for: "verify", email, password });
    if (error) setError(friendly(error));
  }

  /** Runs one form submission: one at a time, with any failure shown on the page. */
  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch {
      setError(UNREACHABLE);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    return run(async () => {
      if (mode === "forgot") {
        const { error } = await sendResetCode(email);
        if (error) return setError(friendly(error));
        setResent(false);
        return setWaiting({ for: "reset", email });
      }
      if (mode === "sign-up") {
        const { error } = await backend().auth.signUp.email({ email, password, name: email.split("@")[0] });
        if (error) return setError(friendly(error.code));
        return askForCode(email, password);
      }
      return signIn(email, password);
    });
  }

  function onCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!waiting) return;
    const form = new FormData(event.currentTarget);
    const code = codeFrom(form);
    return run(async () => {
      const password = waiting.for === "verify" ? waiting.password : String(form.get("password") ?? "");
      const { error } = waiting.for === "verify" ? await verifyEmail(waiting.email, code) : await resetPassword(waiting.email, code, password);
      if (error) return setError(friendly(error));
      return signIn(waiting.email, password);
    });
  }

  const isSignUp = mode === "sign-up";
  const isForgot = mode === "forgot";
  const switchTo = (to: typeof mode) => {
    setMode(to);
    setError(null);
  };
  if (session.status === "signed-in" && !waiting && !busy) {
    return (
      <SplitPage>
        <div className="flex w-full max-w-sm flex-col gap-4">
          <h1 className="title-sm">You&apos;re signed in</h1>
          <p className="text-muted">
            Signed in as <strong>{session.email}</strong>.
            {!session.emailVerified && " Your email isn't verified yet."}
          </p>
          <div className="flex gap-5">
            {next && (
              <Link href={next} className="link font-medium">
                Continue
              </Link>
            )}
            <Link href="/drills" className="link inline-flex min-h-11 items-center">
              Go to drills
            </Link>
            <Link href="/account" className="link inline-flex min-h-11 items-center">
              {session.emailVerified ? "Your account" : "Verify your email"}
            </Link>
          </div>
        </div>
      </SplitPage>
    );
  }
  const alert = error && (
    <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-rose-700 dark:bg-rose-950 dark:text-rose-200">
      {error}
    </p>
  );
  if (waiting) {
    const reset = waiting.for === "reset";
    return (
      <SplitPage>
        <div className="flex w-full max-w-sm flex-col gap-6">
          <h1 className="title-sm">{reset ? "Choose a new password" : "Check your email"}</h1>
          <p className="text-muted">
            {reset ? (
              <>
                If <strong>{waiting.email}</strong> has an account, we&apos;ve sent it a 6-digit code.
              </>
            ) : (
              <>
                We sent a 6-digit code to <strong>{waiting.email}</strong>. Enter it here to finish.
              </>
            )}{" "}
            It can take a minute to arrive; check spam if you don&apos;t see it.
          </p>
          <form onSubmit={onCode} className="flex flex-col gap-4">
            <CodeInput />
            {reset && (
              <label className="flex flex-col gap-1.5">
                New password
                <input name="password" type="password" autoComplete="new-password" minLength={10} required className={INPUT} />
                <span className="text-sm text-muted">At least 10 characters.</span>
              </label>
            )}
            {alert}
            <button type="submit" disabled={busy} className="btn">
              {busy ? "Please wait…" : reset ? "Change password" : "Verify email"}
            </button>
          </form>
          {resent && (
            <p role="status" className="text-sm text-muted">
              Sent again. Use the code in the newest email.
            </p>
          )}
          <div className="flex flex-col items-center gap-1">
            <button type="button" onClick={resend} className="link inline-flex min-h-11 items-center">
              Send a new code
            </button>
            <button
              type="button"
              onClick={() => {
                setWaiting(null);
                switchTo("sign-in");
              }}
              className="link inline-flex min-h-11 items-center"
            >
              Back to sign in
            </button>
          </div>
        </div>
      </SplitPage>
    );
  }
  return (
    <SplitPage>
      <div className="flex w-full max-w-sm flex-col gap-6">
        <h1 className="title-sm">{isForgot ? "Reset your password" : isSignUp ? "Create an account" : "Sign in"}</h1>
        {isForgot && <p className="text-muted">Enter your email and we&apos;ll send you a code to choose a new password.</p>}
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate={false}>
          <label className="flex flex-col gap-1.5">
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              className={INPUT}
            />
          </label>
          {!isForgot && <label className="flex flex-col gap-1.5">
            Password
            <input
              name="password"
              type="password"
              autoComplete={isSignUp ? "new-password" : "current-password"}
              minLength={10}
              required
              className={INPUT}
            />
            {isSignUp && <span className="text-sm text-muted">At least 10 characters.</span>}
          </label>}
          {alert}
          <button
            type="submit"
            disabled={busy}
            className="btn"
          >
            {busy ? "Please wait…" : isForgot ? "Email me a code" : isSignUp ? "Create account" : "Sign in"}
          </button>
        </form>
        <div className="flex flex-col items-center gap-1">
          {mode === "sign-in" && (
            <button type="button" className="link inline-flex min-h-11 items-center" onClick={() => switchTo("forgot")}>
              Forgot password?
            </button>
          )}
          <button type="button" className="link inline-flex min-h-11 items-center" onClick={() => switchTo(mode === "sign-in" ? "sign-up" : "sign-in")}>
            {isForgot ? "Back to sign in" : isSignUp ? "Already have an account? Sign in" : "New here? Create an account"}
          </button>
        </div>
      </div>
    </SplitPage>
  );
}

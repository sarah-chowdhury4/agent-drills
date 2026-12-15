"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { backend, ensureProfile } from "@/lib/backend";
import { announceAuthChange } from "@/lib/use-session";

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match an account.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "An account with this email already exists. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use a password of at least 10 characters.",
  INVALID_EMAIL: "Enter a valid email address.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
};

function friendly(code: string | undefined): string {
  return (code && MESSAGES[code]) || "Something went wrong. Try again.";
}

export default function SignInPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
          ? await auth.signUp.email({ email, password, name: email.split("@")[0] })
          : await auth.signIn.email({ email, password });
      if (result.error) {
        setError(friendly(result.error.code));
        return;
      }
      const { data } = await auth.getSession();
      const userId = data?.session?.user?.id;
      if (userId) {
        const profile = await ensureProfile(userId);
        if ("error" in profile) {
          setError("You're signed in, but we couldn't create your profile. Reload to try again.");
          return;
        }
      }
      announceAuthChange();
      router.push("/");
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const isSignUp = mode === "sign-up";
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

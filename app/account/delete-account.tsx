"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { backend } from "@/lib/backend";
import { announceAuthChange } from "@/lib/use-session";
import { ACCOUNT_ERRORS, INPUT, UNREACHABLE } from "./shared";

/** Deletes the account for good, after a password. Study answers stay, with nothing that identifies the person. */
export function DeleteAccount({ userId, email }: { userId: string; email: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [inStudy, setInStudy] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const password = useRef<HTMLInputElement>(null);

  // Only people who took part are told about the study. If we can't tell, they can't go on: they
  // would be deleting without knowing what stays.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const own = await backend().from("study_sessions").select("user_id").eq("user_id", userId).maybeSingle();
        if (cancelled) return;
        if (own.error) setError(UNREACHABLE);
        else setInStudy(own.data !== null);
      } catch {
        if (!cancelled) setError(UNREACHABLE);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  useEffect(() => {
    if (inStudy !== null) password.current?.focus();
  }, [inStudy]);

  function cancel() {
    setOpen(false);
    setInStudy(null);
    setError(null);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: password.current?.value ?? "" }),
      });
      if (!res.ok) {
        const { code } = (await res.json().catch(() => ({}))) as { code?: string };
        setError(code === "INVALID_PASSWORD" ? "That isn't your password." : (ACCOUNT_ERRORS[code ?? ""] ?? "We couldn't delete your account. Try again."));
        return setBusy(false);
      }
    } catch {
      setError(UNREACHABLE);
      return setBusy(false);
    }
    // The account is gone; this only clears what the browser still holds.
    await backend().auth.signOut().catch(() => {});
    router.replace("/account/deleted");
    announceAuthChange();
  }

  return (
    <section aria-labelledby="delete-heading" className="space-y-4 border-t border-line pt-8">
      <h2 id="delete-heading" className="heading">Delete account</h2>
      <p>This permanently deletes your account and your drill history. It can&apos;t be undone.</p>
      {!open ? (
        <button type="button" className={DANGER} onClick={() => setOpen(true)}>
          Delete account…
        </button>
      ) : inStudy === null ? (
        error ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{error}</p> : <p className="text-sm text-muted">Loading…</p>
      ) : (
        <form onSubmit={onSubmit} className="flex max-w-sm flex-col gap-4 rounded-lg border border-rose-700 bg-paper p-5 dark:border-rose-400">
          <p>
            You&apos;re about to delete <strong className="break-all">{email}</strong>.
          </p>
          {inStudy && <p>Your study answers stay, without your email or anything that identifies you.</p>}
          <label className="flex flex-col gap-1.5">
            Your password
            <input ref={password} name="password" type="password" autoComplete="current-password" required className={INPUT} />
          </label>
          {error && (
            <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy} className={DANGER}>
              {busy ? "Deleting…" : "Delete my account"}
            </button>
            <button type="button" disabled={busy} className="btn-quiet" onClick={cancel}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

const DANGER =
  "min-h-[54px] rounded-lg border-2 border-rose-700 px-5 py-2 font-mono text-[0.94rem] font-medium uppercase text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-400 dark:text-rose-300 dark:hover:bg-rose-950";

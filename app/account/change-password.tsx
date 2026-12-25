"use client";

import { useState } from "react";
import { backend } from "@/lib/backend";
import { ACCOUNT_ERRORS, INPUT, UNREACHABLE } from "./shared";

/** Changes the password and signs out every other device. */
export function ChangePassword() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("current") ?? "");
    const newPassword = String(data.get("new") ?? "");
    if (newPassword === currentPassword) return setMessage({ ok: false, text: "The new password is the same as the current one." });
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await backend().auth.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
      if (error) return setMessage({ ok: false, text: error.status === 0 ? UNREACHABLE : (ACCOUNT_ERRORS[error.code ?? ""] ?? "We couldn't change your password. Try again.") });
      form.reset();
      setMessage({ ok: true, text: "Password changed. Any other devices have been signed out." });
    } catch {
      setMessage({ ok: false, text: UNREACHABLE });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="password-heading" className="space-y-4">
      <h2 id="password-heading" className="text-lg font-semibold">Change password</h2>
      <form onSubmit={onSubmit} className="flex max-w-sm flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Current password
          <input name="current" type="password" autoComplete="current-password" required className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          New password
          <input name="new" type="password" autoComplete="new-password" minLength={10} required className={INPUT} />
          <span className="text-xs text-zinc-500 dark:text-zinc-400">At least 10 characters.</span>
        </label>
        {message && (
          <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-green-800 dark:text-green-300" : "text-red-800 dark:text-red-300"}`}>
            {message.text}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn self-start px-4 py-2">
          {busy ? "Changing…" : "Change password"}
        </button>
      </form>
    </section>
  );
}

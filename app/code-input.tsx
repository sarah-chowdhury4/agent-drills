/** The 6-digit code from an email. Phones offer to fill it in, and pasted spaces are dropped. */
export function CodeInput() {
  return (
    <label className="flex flex-col gap-1 text-sm">
      6-digit code
      <input
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\s*(\d\s*){6}"
        title="The 6 digits from the email"
        required
        className="rounded-md border border-zinc-300 px-3 py-2 text-base tracking-widest dark:border-zinc-700 dark:bg-zinc-950"
      />
    </label>
  );
}

export const codeFrom = (form: FormData) => String(form.get("code") ?? "").replace(/\s/g, "");

/** The 6-digit code from an email. Phones offer to fill it in, and pasted spaces are dropped. */
export function CodeInput() {
  return (
    <label className="flex flex-col gap-1.5">
      6-digit code
      <input
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\s*(\d\s*){6}"
        title="The 6 digits from the email"
        required
        className="field font-mono text-xl tracking-[0.3em]"
      />
    </label>
  );
}

export const codeFrom = (form: FormData) => String(form.get("code") ?? "").replace(/\s/g, "");

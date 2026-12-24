export const INPUT = "rounded-md border border-zinc-300 px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-950";
export const UNREACHABLE = "We couldn't reach the server. Check your connection and try again.";

export const ACCOUNT_ERRORS: Record<string, string> = {
  INVALID_PASSWORD: "That isn't your current password.",
  PASSWORD_TOO_SHORT: "Use a password of at least 10 characters.",
  PASSWORD_TOO_LONG: "That password is too long. Use a shorter one.",
  SIGNED_OUT: "You've been signed out. Sign in and try again.",
  EDITOR_ACCOUNT: "Editor accounts can't be deleted here.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
};

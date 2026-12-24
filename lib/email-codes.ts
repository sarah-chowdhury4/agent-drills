"use client";

import { backend } from "./backend";

// Sign-up and password reset email a 6-digit code instead of a link. The links the backend emails open
// its own amplify.app address, which some antivirus programs block; a code is typed into this site.

type Result = { error: string | null };

async function post(path: string, body: Record<string, string>): Promise<Result> {
  try {
    await backend().auth.$fetch(path, { method: "POST", body });
    return { error: null };
  } catch (e) {
    // The server's refusals (a wrong code, too many tries) are thrown too. Anything without a status never got an answer.
    const { code, status } = e as { code?: string; status?: number };
    if (!status) throw e;
    return { error: status === 429 ? "over_request_rate_limit" : (code ?? "UNKNOWN") };
  }
}

export const sendVerifyCode = (email: string) => post("/email-otp/send-verification-otp", { email, type: "email-verification" });
export const verifyEmail = (email: string, otp: string) => post("/email-otp/verify-email", { email, otp });
export const sendResetCode = (email: string) => post("/email-otp/request-password-reset", { email });
export const resetPassword = (email: string, otp: string, password: string) => post("/email-otp/reset-password", { email, otp, password });

export const CODE_ERRORS: Record<string, string> = {
  INVALID_OTP: "That code isn't right. Check the newest email from us.",
  OTP_EXPIRED: "That code has expired. Ask for a new one.",
  TOO_MANY_ATTEMPTS: "Too many wrong codes. Ask for a new one.",
  PASSWORD_TOO_SHORT: "Use a password of at least 10 characters.",
  PASSWORD_TOO_LONG: "That password is too long. Use a shorter one.",
  over_request_rate_limit: "Too many attempts. Wait a minute and try again.",
};

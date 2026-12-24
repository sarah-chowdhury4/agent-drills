// Deletes the caller's own account: see app/account/delete/route.ts.
// The one place the website uses the backend's admin access. It never takes a user ID from the
// request: the account is whoever the caller's own session and password belong to.
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { requestHeaders } from "./backend-proxy";
import { STUDY_DRILLS } from "./study";

type Refusal = { status: number; code: string };
export type DeleteResult = { ok: true } | ({ ok: false } & Refusal);
const no = (status: number, code: string): DeleteResult => ({ ok: false, status, code });

/** Only a page on this site may ask: the browser sets Origin, and other sites can't fake it. */
export function sameSite(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  try {
    const host = headers.get("x-forwarded-host") ?? headers.get("host");
    return !!host && new URL(headers.get("origin") ?? "").host === host;
  } catch {
    return false;
  }
}

export async function deleteAccount(headers: Headers, password: unknown, backendUrl: string, publishableKey: string): Promise<DeleteResult> {
  if (!sameSite(headers)) return no(403, "WRONG_SITE");
  if (typeof password !== "string" || !password || password.length > 200) return no(400, "INVALID_PASSWORD");
  const base = backendUrl.replace(/\/+$/, "");

  // The sign-in service checks the caller's session and password, as the caller.
  const own = requestHeaders(headers);
  own.set("apikey", publishableKey);
  own.set("content-type", "application/json");
  const check = await fetch(`${base}/auth/verify-password`, { method: "POST", headers: own, body: JSON.stringify({ password }), cache: "no-store" });
  if (check.status === 429) return no(429, "over_request_rate_limit");
  if (check.status === 401) return no(401, "SIGNED_OUT");
  if (!check.ok) return check.status < 500 ? no(400, "INVALID_PASSWORD") : no(502, "UNAVAILABLE");
  const session = await fetch(`${base}/auth/get-session`, { headers: own, cache: "no-store" });
  const userId = session.ok ? ((await session.json()) as { user?: { id?: string } } | null)?.user?.id : undefined;
  if (!userId) return no(401, "SIGNED_OUT");

  const db = createClient(base, { awsCredentialsProvider: fromNodeProviderChain() });
  const profile = await db.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  if (profile.error) return no(502, "UNAVAILABLE");
  if (profile.data?.role === "editor") return no(403, "EDITOR_ACCOUNT");

  const kept = await db.rpc("keep_study_data", { p_user_id: userId, p_study_drills: [...STUDY_DRILLS] });
  if (kept.error) return no(502, "UNAVAILABLE");
  const gone = await createServerAdmin({ baseUrl: `${base}/auth` }).deleteUser({ userId });
  return gone.error ? no(502, "UNAVAILABLE") : { ok: true };
}

"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";
import { retryFetch } from "./retry-fetch";

type Backend = ReturnType<typeof createClient>;

let client: Backend | undefined;

/** The browser's backend client. Call it only from effects and event handlers, never while rendering. */
export function backend(): Backend {
  if (!client) {
    const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!;
    if (!key) {
      throw new Error("The backend key is missing. Start the app with `aws amplifygen3 local run`.");
    }
    // Through the site's own address, not the backend's: see app/backend/[...path]/route.ts.
    client = createClient(`${window.location.origin}/backend`, key, { global: { fetch: retryFetch } });
  }
  return client;
}

/**
 * Creates the signed-in user's profile row the first time they sign in.
 * The role always starts as "player"; only `npm run set-editor` changes it.
 */
export async function ensureProfile(userId: string): Promise<{ role: string } | { error: string }> {
  const db = backend();
  const existing = await db.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  if (existing.error) return { error: existing.error.message };
  if (existing.data) return { role: existing.data.role as string };

  const created = await db.from("profiles").insert({ user_id: userId }).select("role").single();
  if (!created.error) return { role: created.data.role as string };

  // Another tab or component may have created it a moment ago (409): read it again.
  const retry = await db.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  if (retry.data) return { role: retry.data.role as string };
  return { error: created.error.message };
}

"use client";

import { useEffect, useState } from "react";
import { backend, ensureProfile } from "./backend";

/** Fired after sign-in or sign-out so every useSession() reloads the session. */
export const AUTH_CHANGED = "agentdrills:auth-changed";

export function announceAuthChange() {
  window.dispatchEvent(new Event(AUTH_CHANGED));
}

export type SessionState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; userId: string; email: string; emailVerified: boolean; role: string }
  | { status: "error"; message: string };

/** Reads the current session on load and makes sure the user has a profile row. */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const { data } = await backend().auth.getSession();
        const user = data?.session?.user;
        if (!user) {
          if (!cancelled) setState({ status: "signed-out" });
          return;
        }
        const profile = await ensureProfile(user.id);
        if (cancelled) return;
        if ("error" in profile) setState({ status: "error", message: "We couldn't load your profile. Try again." });
        else
          setState({
            status: "signed-in",
            userId: user.id,
            email: user.email ?? "",
            emailVerified: Boolean(user.emailVerified),
            role: profile.role,
          });
      } catch {
        if (!cancelled) setState({ status: "error", message: "We couldn't reach the server. Try again." });
      }
    };
    load();
    window.addEventListener(AUTH_CHANGED, load);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGED, load);
    };
  }, []);

  return state;
}

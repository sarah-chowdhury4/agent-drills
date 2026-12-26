"use client";

import { useEffect, useState } from "react";
import { backend, ensureProfile } from "./backend";

/** Fired after sign-in or sign-out so every useSession() reloads the session, in this tab and the others. */
export const AUTH_CHANGED = "agentdrills:auth-changed";

export function announceAuthChange() {
  window.dispatchEvent(new Event(AUTH_CHANGED));
  const others = new BroadcastChannel(AUTH_CHANGED);
  others.postMessage(null);
  others.close();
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
            // Missing when the session check failed and the library fell back to the stored token:
            // only an address the server says is unverified counts as unverified.
            emailVerified: user.emailVerified !== false,
            role: profile.role,
          });
      } catch {
        if (!cancelled) setState({ status: "error", message: "We couldn't reach the server. Try again." });
      }
    };
    load();
    window.addEventListener(AUTH_CHANGED, load);
    const otherTabs = new BroadcastChannel(AUTH_CHANGED);
    otherTabs.onmessage = load;
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGED, load);
      otherTabs.close();
    };
  }, []);

  return state;
}

"use client";

import { useEffect, useState } from "react";
import { backend } from "./backend";
import type { Progress } from "./progress";
import { useSession } from "./use-session";

export type ProgressState = { status: "loading" } | { status: "signed-out" } | { status: "error" } | { status: "ready"; progress: Progress; today: Date };

/**
 * The signed-in player's numbers. Read again whenever the page is shown, including when Next.js
 * brings back a page it kept, so a drill solved in between counts without a reload.
 */
export function useProgress(): ProgressState {
  const session = useSession();
  const userId = session.status === "signed-in" ? session.userId : null;
  const [load, setLoad] = useState<{ userId: string; state: ProgressState } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      let state: ProgressState = { status: "error" };
      try {
        const { data, error } = await backend().rpc("my_progress");
        if (!error && data) state = { status: "ready", progress: data as Progress, today: new Date() };
      } catch {
        // shown as an error
      }
      if (!cancelled) setLoad({ userId, state });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (session.status !== "signed-in") return { status: session.status };
  // Only this account's numbers: they may have signed in as someone else since.
  return load?.userId === userId ? load.state : { status: "loading" };
}

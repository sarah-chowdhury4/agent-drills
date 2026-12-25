"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { backend } from "./backend";
import type { Progress } from "./progress";
import { useSession } from "./use-session";

export type ProgressState = { status: "loading" } | { status: "signed-out" } | { status: "error" } | { status: "ready"; progress: Progress; today: Date };

// The header's count (useSolved) comes from the latest read, whichever page made it.
type Solved = { userId: string; solved: number; total: number };
let latest: Solved | null = null;
let reading: { userId: string; result: Promise<Progress | null> } | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** null: it couldn't be read. Two askers at the same time share one request. */
function readProgress(userId: string): Promise<Progress | null> {
  if (reading?.userId === userId) return reading.result;
  const result = (async () => {
    try {
      const { data, error } = await backend().rpc("my_progress");
      if (error || !data) return null;
      const { solved, total } = data as Progress;
      latest = { userId, solved, total };
      listeners.forEach((fn) => fn());
      return data as Progress;
    } catch {
      return null;
    } finally {
      reading = null;
    }
  })();
  reading = { userId, result };
  return result;
}

/** Call after an answer was saved, so the header's count is right. */
export function answerSaved() {
  if (latest) void readProgress(latest.userId);
}

/** Drills solved out of drills live, for the header. null: signed out, or not known yet. */
export function useSolved(): Solved | null {
  const session = useSession();
  const userId = session.status === "signed-in" ? session.userId : null;
  const known = useSyncExternalStore(subscribe, () => latest, () => null);
  useEffect(() => {
    if (userId && latest?.userId !== userId) void readProgress(userId);
  }, [userId]);
  return known?.userId === userId ? known : null;
}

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
      const progress = await readProgress(userId);
      if (!cancelled) setLoad({ userId, state: progress ? { status: "ready", progress, today: new Date() } : { status: "error" } });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (session.status !== "signed-in") return { status: session.status };
  // Only this account's numbers: they may have signed in as someone else since.
  return load?.userId === userId ? load.state : { status: "loading" };
}

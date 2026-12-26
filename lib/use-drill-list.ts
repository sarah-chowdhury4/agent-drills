"use client";

import { useEffect, useState } from "react";
import { backend } from "./backend";
import { useSession } from "./use-session";

export type DrillRow = { id: number; slug: string; title: string; format: string; difficulty: number; is_hero: boolean; tool_slugs: string[] | null; published_at: string };

export type DrillListState =
  | { status: "loading" }
  | { status: "error" }
  /** done: the best result per drill this player has answered. picked: their tools' slugs; null for guests. */
  | { status: "ready"; rows: DrillRow[]; done: Map<number, boolean>; picked: Set<string> | null; now: Date };

/** The approved drills this visitor may see (RLS: guests get only the sample) and how they did on each. guests: false skips it for them. */
export function useDrillList({ guests = true } = {}): DrillListState {
  const session = useSession();
  const [load, setLoad] = useState<DrillListState>({ status: "loading" });

  useEffect(() => {
    if (session.status === "loading" || (!guests && session.status !== "signed-in")) return;
    let cancelled = false;
    (async () => {
      try {
        const db = backend();
        const drills = await db
          .from("drills")
          .select("id, slug, title, format, difficulty, is_hero, tool_slugs, published_at")
          .not("published_at", "is", null)
          .order("is_hero", { ascending: false })
          .order("published_at", { ascending: false });
        if (drills.error) throw drills.error;
        // Best result per drill for this player (their own attempts only, by RLS).
        const done = new Map<number, boolean>();
        // The player's tools (slugs), for "For your tools"; null for guests.
        let picked: Set<string> | null = null;
        if (session.status === "signed-in") {
          const mine = await db.from("user_tools").select("tools(slug)");
          if (mine.error) throw mine.error;
          picked = new Set((mine.data as unknown as { tools: { slug: string } | null }[]).map((r) => r.tools?.slug).filter((x): x is string => !!x));
          const attempts = await db.from("attempts").select("drill_id, correct").eq("user_id", session.userId);
          if (attempts.error) throw attempts.error;
          for (const a of attempts.data as { drill_id: number; correct: boolean }[]) {
            done.set(a.drill_id, done.get(a.drill_id) || a.correct);
          }
        }
        if (!cancelled) setLoad({ status: "ready", rows: drills.data as DrillRow[], done, picked, now: new Date() });
      } catch {
        if (!cancelled) setLoad({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session, guests]);

  return load;
}

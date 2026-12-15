"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { useSession } from "@/lib/use-session";

type Row = { id: number; slug: string; title: string; format: string; difficulty: number; is_hero: boolean };
type Load = { status: "loading" } | { status: "ready"; rows: Row[]; done: Map<number, boolean> } | { status: "error" };

/** Approved drills for players (RLS hides drafts); only the sample drill for guests. */
export function DrillList() {
  const session = useSession();
  const [load, setLoad] = useState<Load>({ status: "loading" });

  useEffect(() => {
    if (session.status === "loading") return;
    let cancelled = false;
    (async () => {
      try {
        const db = backend();
        const drills = await db
          .from("drills")
          .select("id, slug, title, format, difficulty, is_hero")
          .not("published_at", "is", null)
          .order("is_hero", { ascending: false })
          .order("published_at", { ascending: false });
        if (drills.error) throw drills.error;
        // Best result per drill for this player (their own attempts only, by RLS).
        const done = new Map<number, boolean>();
        if (session.status === "signed-in") {
          const attempts = await db.from("attempts").select("drill_id, correct").eq("user_id", session.userId);
          if (attempts.error) throw attempts.error;
          for (const a of attempts.data as { drill_id: number; correct: boolean }[]) {
            done.set(a.drill_id, done.get(a.drill_id) || a.correct);
          }
        }
        if (!cancelled) setLoad({ status: "ready", rows: drills.data as Row[], done });
      } catch {
        if (!cancelled) setLoad({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  if (load.status === "loading") return <p className="text-zinc-500">Loading drills…</p>;
  if (load.status === "error") {
    return (
      <p role="alert" className="text-rose-700 dark:text-rose-400">
        We couldn&apos;t load the drills. Check your connection and reload the page.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {session.status !== "signed-in" && (
        <p className="rounded-lg border border-zinc-300 p-4 text-sm leading-6 dark:border-zinc-700">
          Without an account you can play the sample drill.{" "}
          <Link href="/sign-in" className="underline">Sign in or create a free account</Link> to play every drill and track your progress.
        </p>
      )}
      <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-300 dark:divide-zinc-800 dark:border-zinc-700">
        {load.rows.map((d) => {
          const result = load.done.get(d.id);
          return (
            <li key={d.id}>
              <Link
                href={d.is_hero && session.status !== "signed-in" ? "/try" : `/drills/${d.slug}`}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                <span>
                  <span className="font-medium">{d.title}</span>
                  {d.is_hero && <span className="ml-2 rounded bg-zinc-200 px-1.5 py-0.5 text-xs dark:bg-zinc-800">sample</span>}
                  <span className="block text-xs text-zinc-500">
                    {d.format === "find_line" ? "Find the poisoned line" : "Approve or block"} · difficulty {d.difficulty} of 5
                  </span>
                </span>
                <span className="text-sm text-zinc-500">
                  {result === undefined ? "Not played" : result ? "Solved" : "Tried"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

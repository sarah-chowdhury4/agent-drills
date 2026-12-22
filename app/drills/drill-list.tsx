"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { splitByTools } from "@/lib/tools";
import { useSession } from "@/lib/use-session";

type Row = { id: number; slug: string; title: string; format: string; difficulty: number; is_hero: boolean; tool_slugs: string[] | null };
type Load = { status: "loading" } | { status: "ready"; rows: Row[]; done: Map<number, boolean>; picked: Set<string> | null } | { status: "error" };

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
          .select("id, slug, title, format, difficulty, is_hero, tool_slugs")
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
        if (!cancelled) setLoad({ status: "ready", rows: drills.data as Row[], done, picked });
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

  const ready = load;
  const groups = splitByTools(ready.rows, ready.picked ?? new Set());
  const list = (rows: Row[]) => (
      <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-300 dark:divide-zinc-800 dark:border-zinc-700">
        {rows.map((d) => {
          const result = ready.done.get(d.id);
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
  );

  return (
    <div className="space-y-6">
      {session.status !== "signed-in" && (
        <p className="rounded-lg border border-zinc-300 p-4 text-sm leading-6 dark:border-zinc-700">
          Without an account you can play the sample drill.{" "}
          <Link href="/sign-in" className="underline">Sign in or create a free account</Link> to play every drill and track your progress.
        </p>
      )}
      {load.picked === null ? (
        list(load.rows)
      ) : load.picked.size === 0 ? (
        <>
          <p className="rounded-lg border border-zinc-300 p-4 text-sm leading-6 dark:border-zinc-700">
            <Link href="/tools" className="font-medium underline">Pick the tools you use</Link> and drills about them will come first.
          </p>
          {list(load.rows)}
        </>
      ) : (
        <>
          <section className="space-y-2" aria-labelledby="for-you">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="for-you" className="font-semibold">For your tools</h2>
              <Link href="/tools" className="text-sm underline underline-offset-4">Change your tools</Link>
            </div>
            {groups.forYou.length ? list(groups.forYou) : <p className="text-sm text-zinc-500">No drills for your tools yet. New ones arrive every week.</p>}
          </section>
          {groups.others.length > 0 && (
            <section className="space-y-2" aria-labelledby="other-drills">
              <h2 id="other-drills" className="font-semibold">Other drills</h2>
              {list(groups.others)}
            </section>
          )}
        </>
      )}
    </div>
  );
}

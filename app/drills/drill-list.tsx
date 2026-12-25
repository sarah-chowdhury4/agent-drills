"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { splitWeeks, weekLabel, type DrillWeek } from "@/lib/drill-weeks";
import { splitByTools } from "@/lib/tools";
import { useSession } from "@/lib/use-session";

type Row = { id: number; slug: string; title: string; format: string; difficulty: number; is_hero: boolean; tool_slugs: string[] | null; published_at: string };
type Load = { status: "loading" } | { status: "ready"; rows: Row[]; done: Map<number, boolean>; picked: Set<string> | null; now: Date } | { status: "error" };

/**
 * Approved drills for players (RLS hides drafts), in two tabs: this week's, and every older one by
 * week. The tab is in the address (?show=past). Guests get only the sample drill.
 */
export function DrillList() {
  const session = useSession();
  const showPast = useSearchParams().get("show") === "past";
  const [load, setLoad] = useState<Load>({ status: "loading" });

  useEffect(() => {
    if (session.status === "loading") return;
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
        if (!cancelled) setLoad({ status: "ready", rows: drills.data as Row[], done, picked, now: new Date() });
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
  const { latest, past } = splitWeeks(ready.rows, ready.now);
  const picked = ready.picked ?? new Set<string>();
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
                  <span className="link-nav font-medium">{d.title}</span>
                  {d.is_hero && <span className="ml-2 rounded bg-zinc-200 px-1.5 py-0.5 text-xs dark:bg-zinc-800">sample</span>}
                  <span className="block text-xs text-zinc-500">
                    {d.format === "find_line" ? "Is a line poisoned?" : "Approve or block?"} · difficulty {d.difficulty} of 5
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

  const guest = session.status !== "signed-in";
  return (
    <div className="space-y-6">
      <Tabs showPast={showPast} />
      {guest && (
        <p className="rounded-lg border border-zinc-300 p-4 text-sm leading-6 dark:border-zinc-700">
          Without an account you can play the sample drill.{" "}
          <Link href="/sign-in?next=/drills" className="link">Sign in or create a free account</Link> to play every drill and track your progress.
        </p>
      )}
      {!guest && picked.size === 0 && (
        <p className="rounded-lg border border-zinc-300 p-4 text-sm leading-6 dark:border-zinc-700">
          <Link href="/tools" className="link font-medium">Pick the tools you use</Link> and drills about them will come first.
        </p>
      )}
      {showPast ? (
        <PastWeeks guest={guest} weeks={past} now={ready.now} renderList={(rows) => list(forToolsFirst(rows, picked))} />
      ) : latest === null ? (
        <p className="text-zinc-600 dark:text-zinc-400">No drills yet. New drills arrive on Mondays.</p>
      ) : (
        <>
          {/* Guests see only the sample, so what is new this week isn't known here. */}
          {!guest && !latest.isThisWeek && (
            <p className="text-zinc-600 dark:text-zinc-400">
              New drills arrive on Mondays. Until then, here are the latest ones, from the week of {weekLabel(latest.start, ready.now)}.
            </p>
          )}
          {picked.size === 0 ? list(latest.rows) : <ByTools rows={latest.rows} picked={picked} renderList={list} />}
        </>
      )}
    </div>
  );
}

/** Links, not buttons: each tab has its own address, so Back and shared links work. */
function Tabs({ showPast }: { showPast: boolean }) {
  const tab = (label: string, href: string, current: boolean) => (
    <Link
      href={href}
      scroll={false}
      aria-current={current ? "page" : undefined}
      className={`-mb-px border-b-2 px-1 py-2 font-medium ${current ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100" : "link-nav border-transparent"}`}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Which drills" className="flex gap-6 border-b border-zinc-300 dark:border-zinc-700">
      {tab("This Week", "/drills", !showPast)}
      {tab("Past Drills", "/drills?show=past", showPast)}
    </nav>
  );
}

function forToolsFirst(rows: Row[], picked: Set<string>): Row[] {
  const { forYou, others } = splitByTools(rows, picked);
  return [...forYou, ...others];
}

function PastWeeks(props: { guest: boolean; weeks: DrillWeek<Row>[]; now: Date; renderList: (rows: Row[]) => React.ReactNode }) {
  const { guest, weeks, now, renderList } = props;
  if (weeks.length === 0) {
    return (
      <p className="text-zinc-600 dark:text-zinc-400">
        {guest ? "Past drills are for people with an account." : "No past drills yet. The latest drills move here when newer ones arrive."}
      </p>
    );
  }
  return weeks.map((w) => {
    const id = `week-${w.start.toISOString().slice(0, 10)}`;
    return (
      <section key={id} className="space-y-2" aria-labelledby={id}>
        <h2 id={id} className="font-semibold">Week of {weekLabel(w.start, now)}</h2>
        {renderList(w.rows)}
      </section>
    );
  });
}

function ByTools({ rows, picked, renderList }: { rows: Row[]; picked: Set<string>; renderList: (rows: Row[]) => React.ReactNode }) {
  const { forYou, others } = splitByTools(rows, picked);
  return (
    <>
      <section className="space-y-2" aria-labelledby="for-you">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="for-you" className="font-semibold">For your tools</h2>
          <Link href="/tools" className="link text-sm">Change your tools</Link>
        </div>
        {forYou.length ? renderList(forYou) : <p className="text-sm text-zinc-500">None of these drills are about your tools.</p>}
      </section>
      {others.length > 0 && (
        <section className="space-y-2" aria-labelledby="other-drills">
          <h2 id="other-drills" className="font-semibold">Other drills</h2>
          {renderList(others)}
        </section>
      )}
    </>
  );
}

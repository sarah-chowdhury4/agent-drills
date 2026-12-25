"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { splitByTools } from "@/lib/tools";
import { useDrillList, type DrillRow as Row } from "@/lib/use-drill-list";
import { useSession } from "@/lib/use-session";
import { splitWeeks, weekLabel, type Week } from "@/lib/weeks";
import { LoadingRings } from "../loading-rings";
import { WeekTabs } from "../week-tabs";
import { DrillCards } from "./drill-cards";

/**
 * Approved drills for players (RLS hides drafts), in two tabs: this week's, and every older one by
 * week. The tab is in the address (?show=past). Guests get only the sample drill.
 */
export function DrillList() {
  const session = useSession();
  const showPast = useSearchParams().get("show") === "past";
  const load = useDrillList();

  if (load.status === "loading") return <LoadingRings label="Loading drills" />;
  if (load.status === "error") {
    return (
      <p role="alert" className="text-rose-700 dark:text-rose-400">
        We couldn&apos;t load the drills. Check your connection and reload the page.
      </p>
    );
  }

  const ready = load;
  const { latest, past } = splitWeeks(ready.rows, ready.now, (d) => d.published_at);
  const picked = ready.picked ?? new Set<string>();
  const guest = session.status !== "signed-in";
  const list = (rows: Row[]) => <DrillCards rows={rows} done={ready.done} guest={guest} />;
  const shown = showPast ? past.flatMap((w) => w.rows) : (latest?.rows ?? []);
  const count = guest || !shown.length ? undefined : `${shown.filter((d) => ready.done.get(d.id)).length} of ${shown.length} solved`;
  return (
    <div className="space-y-7">
      <WeekTabs path="/drills" label="Which drills" past="Past drills" showPast={showPast} count={count} />
      {guest && (
        <p className="max-w-prose text-muted">
          Without an account you can play the sample drill.{" "}
          <Link href="/sign-in?next=/drills" className="link">Sign in or create a free account</Link> to play every drill and track your progress.
        </p>
      )}
      {!guest && picked.size === 0 && (
        <p className="max-w-prose text-muted">
          <Link href="/tools" className="link">Pick the tools you use</Link> and drills about them will come first.
        </p>
      )}
      {showPast ? (
        <PastWeeks guest={guest} weeks={past} now={ready.now} renderList={(rows) => list(forToolsFirst(rows, picked))} />
      ) : latest === null ? (
        <p className="text-muted">No drills yet. New drills arrive on Mondays.</p>
      ) : (
        <>
          {/* Guests see only the sample, so what is new this week isn't known here. */}
          {!guest && !latest.isThisWeek && (
            <p className="text-muted">
              New drills arrive on Mondays. Until then, here are the latest ones, from the week of {weekLabel(latest.start, ready.now)}.
            </p>
          )}
          {picked.size === 0 ? list(latest.rows) : <ByTools rows={latest.rows} picked={picked} renderList={list} />}
        </>
      )}
    </div>
  );
}

function forToolsFirst(rows: Row[], picked: Set<string>): Row[] {
  const { forYou, others } = splitByTools(rows, picked);
  return [...forYou, ...others];
}

function PastWeeks(props: { guest: boolean; weeks: Week<Row>[]; now: Date; renderList: (rows: Row[]) => React.ReactNode }) {
  const { guest, weeks, now, renderList } = props;
  if (weeks.length === 0) {
    return (
      <p className="text-muted">
        {guest ? "Past drills are for people with an account." : "No past drills yet. The latest drills move here when newer ones arrive."}
      </p>
    );
  }
  return weeks.map((w) => {
    const id = `week-${w.start.toISOString().slice(0, 10)}`;
    return (
      <section key={id} className="space-y-3.5" aria-labelledby={id}>
        <h2 id={id} className="text-[19px] font-medium">Week of {weekLabel(w.start, now)}</h2>
        {renderList(w.rows)}
      </section>
    );
  });
}

function ByTools({ rows, picked, renderList }: { rows: Row[]; picked: Set<string>; renderList: (rows: Row[]) => React.ReactNode }) {
  const { forYou, others } = splitByTools(rows, picked);
  return (
    <>
      <section className="space-y-3.5" aria-labelledby="for-you">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="for-you" className="text-[19px] font-medium">For your tools</h2>
          <Link href="/tools" className="link text-sm">Change your tools</Link>
        </div>
        {forYou.length ? renderList(forYou) : <p className="text-sm text-muted">None of these drills are about your tools.</p>}
      </section>
      {others.length > 0 && (
        <section className="space-y-3.5" aria-labelledby="other-drills">
          <h2 id="other-drills" className="text-[19px] font-medium">Other drills</h2>
          {renderList(others)}
        </section>
      )}
    </>
  );
}

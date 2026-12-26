"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { splitByTools } from "@/lib/tools";
import { useDrillList, type DrillRow as Row } from "@/lib/use-drill-list";
import { useSession } from "@/lib/use-session";
import { splitWeeks, weekLabel, type Week } from "@/lib/weeks";
import { LoadingRings } from "../loading-rings";
import { WeekTabs } from "../week-tabs";
import { DrillRows } from "./drill-rows";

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
  const group = (id: string, title: string, rows: Row[]) => <DrillRows key={id} id={id} title={title} rows={rows} done={ready.done} guest={guest} />;
  const weekOf = (w: Week<Row>) => `Week of ${weekLabel(w.start, ready.now)}`;
  return (
    <div className="space-y-7">
      <WeekTabs path="/drills" label="Which drills" past="Past drills" showPast={showPast} />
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
        past.length === 0 ? (
          <p className="text-muted">
            {guest ? "Past drills are for people with an account." : "No past drills yet. The latest drills move here when newer ones arrive."}
          </p>
        ) : (
          past.map((w) => group(`week-${w.start.toISOString().slice(0, 10)}`, weekOf(w), forToolsFirst(w.rows, picked)))
        )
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
          {picked.size === 0 ? group("latest", guest ? "Sample drill" : weekOf(latest), latest.rows) : <ByTools rows={latest.rows} picked={picked} renderGroup={group} />}
        </>
      )}
    </div>
  );
}

function forToolsFirst(rows: Row[], picked: Set<string>): Row[] {
  const { forYou, others } = splitByTools(rows, picked);
  return [...forYou, ...others];
}

function ByTools({ rows, picked, renderGroup }: { rows: Row[]; picked: Set<string>; renderGroup: (id: string, title: string, rows: Row[]) => React.ReactNode }) {
  const { forYou, others } = splitByTools(rows, picked);
  return (
    <>
      <div className="space-y-3">
        {forYou.length ? renderGroup("for-you", "For your tools", forYou) : <p className="text-muted">None of these drills are about your tools.</p>}
        <Link href="/tools" className="link inline-flex min-h-11 items-center">Change your tools</Link>
      </div>
      {others.length > 0 && renderGroup("other-drills", "Other drills", others)}
    </>
  );
}

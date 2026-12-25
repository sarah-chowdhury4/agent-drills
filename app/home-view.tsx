"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { backend } from "@/lib/backend";
import { sceneFor, type Drill } from "@/lib/drills";
import { monthLine, type Progress } from "@/lib/progress";
import { useDrillList, type DrillListState } from "@/lib/use-drill-list";
import { useProgress } from "@/lib/use-progress";
import { splitWeeks, weekLabel } from "@/lib/weeks";
import { Bits } from "./bits";
import { ByteStream, DAILY_LINES, POISONED_LINES } from "./byte-stream";
import { DrillCards, QUESTION } from "./drills/drill-cards";
import { LoadingRings } from "./loading-rings";

// Whether someone was signed in here last time: a yes or no, never who. The page is the same file
// for everyone, so without it players would see the visitors' page until their session is read.
const HINT = "agentdrills:signed-in";
const noSubscribe = () => () => {};
function readHint(): boolean {
  try {
    return localStorage.getItem(HINT) === "1";
  } catch {
    return false; // storage is blocked
  }
}
function writeHint(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(HINT, "1");
    else localStorage.removeItem(HINT);
  } catch {
    // storage is blocked: they see the visitors' page for a moment
  }
}

type NextDrill = Pick<Drill, "slug" | "title" | "format" | "difficulty" | "scenario">;

/** The drill to play next, as the home page introduces it. null: it couldn't be loaded, or there is none. */
function useNextDrill(slug: string | null | undefined): NextDrill | null | "loading" {
  const [load, setLoad] = useState<{ slug: string; drill: NextDrill | null } | null>(null);
  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    (async () => {
      const drill = await backend()
        .from("drills")
        .select("slug, title, format, difficulty, scenario")
        .eq("slug", slug)
        .maybeSingle()
        .then(
          (r) => (r.data as unknown as NextDrill | null) ?? null,
          () => null,
        );
      if (!cancelled) setLoad({ slug, drill });
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);
  if (!slug) return null;
  return load?.slug === slug ? load.drill : "loading";
}

/** The home page: `children` introduces the site to visitors; signed-in players get their next drill and this week's. */
export function HomeView({ children }: { children: React.ReactNode }) {
  const state = useProgress();
  const list = useDrillList({ guests: false }); // read alongside the progress, not after it
  const wasSignedIn = useSyncExternalStore(noSubscribe, readHint, () => false);

  useEffect(() => {
    if (state.status === "ready") writeHint(true);
    if (state.status === "signed-out") writeHint(false);
  }, [state.status]);

  if (state.status === "signed-out" || (state.status !== "ready" && !wasSignedIn)) return children;
  if (state.status === "loading") return <LoadingRings label="Loading your drills" />;
  if (state.status === "error") {
    return (
      <Hero title="Welcome back">
        <p role="alert" className="text-rose-700 dark:text-rose-400">
          We couldn&apos;t load your progress. Check your connection and reload the page.
        </p>
        <Link href="/drills" className="btn">
          All drills
        </Link>
      </Hero>
    );
  }
  return <PlayerHome progress={state.progress} list={list} />;
}

export function Hero({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="wrap grid items-end gap-x-[clamp(28px,6vw,90px)] gap-y-5 pt-[clamp(34px,5vw,64px)] min-[861px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <h1 className="title">{title}</h1>
      <div className="grid justify-items-start gap-4">{children}</div>
    </section>
  );
}

function PlayerHome({ progress, list }: { progress: Progress; list: DrillListState }) {
  const { next, month, played, total } = progress;
  const drill = useNextDrill(next);
  if (drill === "loading" || list.status === "loading") return <LoadingRings label="Loading your drills" />;

  const latest = list.status === "ready" ? splitWeeks(list.rows, list.now, (d) => d.published_at).latest : null;
  return (
    <>
      {next ? (
        <Hero title={drill?.title ?? "Your next drill"}>
          {drill && (
            <>
              <p>{sceneFor(drill).setup}</p>
              <p className="cap">
                {QUESTION[drill.format]} Difficulty {drill.difficulty} of 5
              </p>
            </>
          )}
          <Link href={`/drills/${next}`} className="btn">
            {played === 0 ? "Play your first drill" : "Play this drill"}
          </Link>
        </Hero>
      ) : (
        <Hero title={total > 0 ? "You've solved every drill" : "No drills yet"}>
          <p>New drills arrive on Mondays.</p>
          <Link href="/drills" className="btn">
            All drills
          </Link>
        </Hero>
      )}
      <div className="mt-7">
        <ByteStream lines={DAILY_LINES} poison={POISONED_LINES} size="big" />
      </div>
      <section className="wrap space-y-6 pb-16 pt-5" aria-labelledby="this-week">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <div>
            <h2 id="this-week" className="heading">
              {!latest || latest.isThisWeek || list.status !== "ready" ? "This week" : `Week of ${weekLabel(latest.start, list.now)}`}
            </h2>
            <p className="pt-1.5 text-muted">{monthLine(month)}</p>
          </div>
          <Bits solved={month.solved} total={month.published} />
        </div>
        {latest && list.status === "ready" ? (
          <DrillCards rows={latest.rows} done={list.done} guest={false} />
        ) : (
          <p className="text-muted">
            {list.status === "error" ? "We couldn't load this week's drills. Reload the page to try again." : "New drills arrive on Mondays."}
          </p>
        )}
      </section>
    </>
  );
}

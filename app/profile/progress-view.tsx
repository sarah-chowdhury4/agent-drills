"use client";

import Link from "next/link";
import { ATTACKS } from "@/lib/attacks.mjs";
import { monthLine, type Progress } from "@/lib/progress";
import { useProgress } from "@/lib/use-progress";
import { Bits } from "../bits";
import { LoadingRings } from "../loading-rings";
import { SplitPage } from "../split";
import { ActivityHeatmap } from "./activity-heatmap";

const LEVELS = { easy: "Easy", medium: "Medium", hard: "Hard" };

/** Your progress: the monthly line, drills solved out of drills live, a year of activity, and results by attack type and difficulty. */
export function ProgressView() {
  const load = useProgress();

  if (load.status === "loading") return <LoadingRings label="Loading your progress" />;
  if (load.status === "signed-out") {
    return (
      <SplitPage>
        <h1 className="title">Your profile</h1>
        <p className="max-w-[46ch] text-lg text-muted">Sign in to save your answers and see which attacks you spot and which you miss.</p>
        <Link href="/sign-in?next=/profile" className="btn">
          Sign in
        </Link>
      </SplitPage>
    );
  }
  if (load.status === "error") {
    return (
      <main className="flex-1">
        <p role="alert" className="wrap clear pb-16 text-rose-700 dark:text-rose-400">
          We couldn&apos;t load your progress. Check your connection and reload the page.
        </p>
      </main>
    );
  }
  const { progress: p, today } = load;
  const byAttack = new Map(p.by_attack.map((a) => [a.attack, a]));

  return (
    <main className="flex-1">
      <div className="split">
        <header className="split-text">
          <h1 className="title">Your profile</h1>
          <p className="text-lg text-muted">{monthLine(p.month)}</p>
          {p.played > 0 && (
            <p className="text-lg text-muted">
              You&apos;ve played {p.played} {p.played === 1 ? "drill" : "drills"} and got {p.first_try} right on the first try.
            </p>
          )}
          {p.next && (
            <Link href={`/drills/${p.next}`} className="btn">
              {p.played === 0 ? "Play your first drill" : "Play the next drill"}
            </Link>
          )}
          <p className="text-muted">
            <Link href="/tools" className="link">Your tools</Link>: drills about them come first in the list.
          </p>
        </header>
        <Solved progress={p} />
      </div>

      <div className="wrap space-y-16 py-16">
        <ActivityHeatmap days={p.days} today={today} isNew={p.played === 0 && p.days.length === 0} />

        <div className="grid gap-x-[clamp(28px,6vw,90px)] gap-y-12 min-[861px]:grid-cols-2">
          <Bars
            id="mastery"
            title="Attacks you can spot"
            rows={Object.entries(ATTACKS).map(([id, a]) => {
              const s = byAttack.get(id);
              return { name: a.name.charAt(0).toUpperCase() + a.name.slice(1), solved: s?.solved ?? 0, of: s?.played ?? 0, none: "Not practised yet" };
            })}
          />
          {p.by_difficulty.length > 0 && (
            <Bars id="difficulty" title="By difficulty" rows={p.by_difficulty.map((d) => ({ name: LEVELS[d.level], solved: d.solved, of: d.total, none: "None yet" }))} />
          )}
        </div>
      </div>
    </main>
  );
}

/** Solved out of the drills live now, as a number and in binary. */
function Solved({ progress: { solved, total } }: { progress: Progress }) {
  return (
    <section aria-label="Drills solved" className="split-art dk grid content-center gap-6 px-[clamp(20px,5vw,70px)] py-11">
      <p className="text-[clamp(84px,11vw,156px)] font-medium leading-[0.9] tracking-[-0.06em]">
        {solved}
        <span aria-hidden="true">/</span>
        <span className="sr-only"> of </span>
        {total}
      </p>
      <Bits solved={solved} total={total} />
      <p className="cap">Drills solved</p>
    </section>
  );
}

function Bars({ id, title, rows }: { id: string; title: string; rows: { name: string; solved: number; of: number; none: string }[] }) {
  return (
    <section className="space-y-5" aria-labelledby={id}>
      <h2 id={id} className="heading">{title}</h2>
      <ul className="space-y-4">
        {rows.map(({ name, solved, of, none }) => (
          <li key={name} className="space-y-1.5">
            <div className="flex flex-wrap justify-between gap-x-3">
              <span className="font-medium">{name}</span>
              <span className="text-muted">{of ? `${solved} of ${of} solved` : none}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-[3px] bg-(--heat-0)" aria-hidden="true">
              <div className="h-full animate-[fill_700ms_ease-out] bg-go" style={{ width: `${of ? Math.round((solved / of) * 100) : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

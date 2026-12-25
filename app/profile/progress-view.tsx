"use client";

import Link from "next/link";
import { ATTACKS } from "@/lib/attacks.mjs";
import { activityGrid, monthLine } from "@/lib/progress";
import { useProgress } from "@/lib/use-progress";
import { SolvedCount } from "../solved-count";

/** Your progress: the monthly line, drills solved out of drills live, an activity grid and mastery by attack type. */
export function ProgressView() {
  const load = useProgress();

  if (load.status === "loading") {
    return <p className="text-zinc-500">Loading your progress…</p>;
  }
  if (load.status === "signed-out") {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold">Your profile</h1>
        <p>Sign in to save your answers and see which attacks you spot and which you miss.</p>
        <Link href="/sign-in?next=/profile" className="btn inline-block px-4 py-2">
          Sign in
        </Link>
      </div>
    );
  }
  if (load.status === "error") {
    return (
      <p role="alert" className="text-rose-700 dark:text-rose-400">
        We couldn&apos;t load your progress. Check your connection and reload the page.
      </p>
    );
  }
  const { progress: p, today } = load;
  const weeks = activityGrid(p.days, today);
  const byAttack = new Map(p.by_attack.map((a) => [a.attack, a]));
  const total = p.days.reduce((n, d) => n + d.count, 0);

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Your profile</h1>
        <p className="text-lg">{monthLine(p.month)}</p>
        <p className="text-sm">
          <Link href="/tools" className="link">Your tools</Link>: drills about them come first in the list.
        </p>
      </header>

      <SolvedCount progress={p} full />

      {p.played === 0 ? (
        <p>You haven&apos;t played a drill yet. Your activity and the attacks you spot will show up here.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-3 text-center">
          {[
            ["Drills played", p.played],
            ["Right on the first try", p.first_try],
          ].map(([label, n]) => (
            <div key={label} className="rounded-lg border border-zinc-300 p-3 dark:border-zinc-700">
              <dd className="text-2xl font-semibold">{n}</dd>
              <dt className="text-xs text-zinc-500">{label}</dt>
            </div>
          ))}
        </dl>
      )}

      <section className="space-y-2" aria-labelledby="activity">
        <h2 id="activity" className="font-semibold">Activity, last {weeks.length} weeks</h2>
        <div className="flex gap-1" role="img" aria-label={`${total} answers in the last ${weeks.length} weeks`}>
          {weeks.map((week, w) => (
            <div key={w} className="flex flex-col gap-1">
              {week.map((d, i) => (
                <span
                  key={i}
                  title={d ? `${d.day}: ${d.count} answer${d.count === 1 ? "" : "s"}` : undefined}
                  className={`h-3 w-3 rounded-sm ${
                    !d
                      ? "bg-transparent"
                      : d.count === 0
                        ? "bg-zinc-200 dark:bg-zinc-800"
                        : d.count < 3
                          ? "bg-emerald-300 dark:bg-emerald-800"
                          : "bg-emerald-600 dark:bg-emerald-500"
                  }`}
                />
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="mastery">
        <h2 id="mastery" className="font-semibold">Attacks you can spot</h2>
        <ul className="space-y-3">
          {Object.entries(ATTACKS).map(([id, a]) => {
            const s = byAttack.get(id);
            const share = s && s.played ? s.solved / s.played : 0;
            return (
              <li key={id} className="space-y-1">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="font-medium">{a.name.charAt(0).toUpperCase() + a.name.slice(1)}</span>
                  <span className="text-zinc-500">{s ? `${s.solved} of ${s.played} solved` : "Not practised yet"}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" aria-hidden="true">
                  <div className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500" style={{ width: `${Math.round(share * 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

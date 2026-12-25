"use client";

import Link from "next/link";
import type { Progress } from "@/lib/progress";
import { useProgress } from "@/lib/use-progress";

const LEVELS = { easy: "Easy", medium: "Medium", hard: "Hard" };

/** Solved drills out of the drills live now: a ring and, at full size, a bar for each difficulty. */
export function SolvedCount({ progress, full = false }: { progress: Progress; full?: boolean }) {
  const { played, solved, total, next, by_difficulty } = progress;
  const size = full ? "h-32 w-32" : "h-20 w-20";
  return (
    <div className={`flex flex-wrap items-center ${full ? "gap-x-8 gap-y-5" : "gap-4"}`}>
      <div role="img" aria-label={`${solved} of ${total} drills solved`} className={`relative shrink-0 ${size}`}>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" fill="none" strokeWidth="8" aria-hidden="true">
          <circle cx="50" cy="50" r="45" className="stroke-zinc-200 dark:stroke-zinc-800" />
          {solved > 0 && total > 0 && (
            <circle cx="50" cy="50" r="45" pathLength={total} strokeDasharray={`${solved} ${total}`} className="stroke-emerald-600 dark:stroke-emerald-500" />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
          <span className={`font-semibold leading-tight ${full ? "text-2xl" : "text-base"}`}>
            {solved}/{total}
          </span>
          <span className="text-xs text-zinc-600 dark:text-zinc-400">solved</span>
        </div>
      </div>
      {full && by_difficulty.length > 0 && (
        <ul className="min-w-48 flex-1 space-y-3">
          {by_difficulty.map((d) => (
            <li key={d.level} className="space-y-1">
              <div className="flex justify-between gap-3 text-sm">
                <span className="font-medium">{LEVELS[d.level]}</span>
                <span className="text-zinc-600 dark:text-zinc-400">
                  {d.solved} of {d.total} solved
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" aria-hidden="true">
                <div className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500" style={{ width: `${(d.solved / d.total) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {solved === 0 && next && (
        <Link href={`/drills/${next}`} className="btn">
          {played === 0 ? "Play your first drill" : "Play the next drill"}
        </Link>
      )}
    </div>
  );
}

/** The small counter on the home and drills pages. `invite`: what signed-out visitors see, if anything. */
export function MyProgress({ invite = false }: { invite?: boolean }) {
  const state = useProgress();
  if (state.status === "ready") return <SolvedCount progress={state.progress} />;
  if (state.status === "signed-out") {
    return invite ? (
      <p>
        <Link href="/sign-in" className="link">
          Sign in to track your progress
        </Link>
      </p>
    ) : null;
  }
  if (state.status === "error") return <p className="text-sm text-zinc-600 dark:text-zinc-400">We couldn&apos;t load your progress. Reload the page to try again.</p>;
  return null;
}

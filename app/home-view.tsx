"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { monthLine } from "@/lib/progress";
import { useProgress } from "@/lib/use-progress";
import { SolvedCount } from "./solved-count";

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

/** The home page: `children` introduces the site to visitors; signed-in players get their next drill. */
export function HomeView({ children }: { children: React.ReactNode }) {
  const state = useProgress();
  const wasSignedIn = useSyncExternalStore(noSubscribe, readHint, () => false);

  useEffect(() => {
    if (state.status === "ready") writeHint(true);
    if (state.status === "signed-out") writeHint(false);
  }, [state.status]);

  if (state.status === "signed-out" || (state.status !== "ready" && !wasSignedIn)) return children;
  if (state.status === "loading") return <p className="text-zinc-500 dark:text-zinc-400">Loading your drills…</p>;

  const progress = state.status === "ready" ? state.progress : null;
  const next = progress?.next;
  return (
    <>
      <h1 className="text-4xl font-semibold tracking-tight">{progress?.played === 0 ? "Welcome" : "Welcome back"}</h1>
      {progress ? (
        <div className="flex flex-wrap items-center gap-5">
          <SolvedCount progress={progress} button={false} />
          <p className="min-w-56 flex-1 text-lg leading-8 text-zinc-700 dark:text-zinc-300">
            {progress.total > 0 && !next ? "You've solved every drill. New ones arrive on Mondays." : monthLine(progress.month)}
          </p>
        </div>
      ) : (
        <p role="alert" className="text-rose-700 dark:text-rose-400">
          We couldn&apos;t load your progress. Check your connection and reload the page.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {next && (
          <Link href={`/drills/${next}`} className="btn px-5 py-2.5">
            {progress.played === 0 ? "Play your first drill" : "Play the next drill"}
          </Link>
        )}
        <Link href="/drills" className={`${next ? "btn-quiet" : "btn"} px-5 py-2.5`}>
          All drills
        </Link>
        <Link href="/profile" className="btn-quiet px-5 py-2.5">
          Your profile
        </Link>
      </div>
    </>
  );
}

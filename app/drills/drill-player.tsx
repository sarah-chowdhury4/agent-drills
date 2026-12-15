"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { backend } from "@/lib/backend";
import { DRILL_COLUMNS, type Answer, type AnswerResult, type Drill, type ReplayStep } from "@/lib/drills";
import { useSession } from "@/lib/use-session";
import { FileViewer } from "./file-viewer";

type Props = { slug: string } | { hero: true };

type Load =
  | { status: "loading" }
  | { status: "ready"; drill: Drill }
  | { status: "not-found" }
  | { status: "error" };

const STEP_MS = 1100;

const ACTOR_LABEL: Record<ReplayStep["actor"], string> = {
  agent: "Agent",
  attacker: "Attacker",
  outcome: "Outcome",
};

export function DrillPlayer(props: Props) {
  const session = useSession();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const key = "hero" in props ? "hero" : props.slug;

  // Load the drill. RLS decides what this caller may see: guests get only the hero drill.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const base = backend().from("drills").select(DRILL_COLUMNS);
        const query = key === "hero" ? base.eq("is_hero", true).limit(1) : base.eq("slug", key).limit(1);
        const { data, error } = await query.maybeSingle();
        if (cancelled) return;
        if (error) setLoad({ status: "error" });
        else if (!data) setLoad({ status: "not-found" });
        else setLoad({ status: "ready", drill: data as unknown as Drill });
      } catch {
        if (!cancelled) setLoad({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
    // Reload when someone signs in or out: what they may see changes.
  }, [key, session.status]);

  if (load.status === "loading") return <p className="text-zinc-500">Loading the drill…</p>;
  if (load.status === "error") {
    return (
      <p role="alert" className="text-rose-700 dark:text-rose-400">
        We couldn&apos;t load this drill. Check your connection and reload the page.
      </p>
    );
  }
  if (load.status === "not-found") {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold">Drill not found</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          {session.status === "signed-in"
            ? "This drill doesn't exist or isn't published yet."
            : "Sign in to play this drill. Without an account you can play the sample drill."}
        </p>
        <div className="flex gap-3">
          <Link href="/try" className="underline">Play the sample drill</Link>
          {session.status !== "signed-in" && <Link href="/sign-in" className="underline">Sign in</Link>}
        </div>
      </div>
    );
  }
  return <Round key={load.drill.id} drill={load.drill} auth={session.status} />;
}

/** One play of one drill: answer, then replay and lesson. */
function Round({ drill, auth }: { drill: Drill; auth: string }) {
  const s = drill.scenario;
  const signedIn = auth === "signed-in";
  const [activeFile, setActiveFile] = useState(0);
  const [selected, setSelected] = useState<{ file: string; line: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [shownSteps, setShownSteps] = useState(0);
  const started = useRef(0);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${drill.title} · AgentDrills`;
  }, [drill.title]);

  // Time runs from the first render of the drill to the answer.
  useEffect(() => {
    started.current = performance.now();
  }, []);

  // Reveal the replay one step at a time; all at once for people who prefer reduced motion.
  useEffect(() => {
    if (!result) return;
    resultHeading.current?.focus();
    const total = result.solution.replay.length;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = window.setTimeout(() => setShownSteps(total), 0);
      return () => window.clearTimeout(id);
    }
    const id = window.setInterval(() => {
      setShownSteps((n) => {
        if (n + 1 >= total) window.clearInterval(id);
        return Math.min(n + 1, total);
      });
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [result]);

  async function submit(answer: Answer) {
    setBusy(true);
    setError(null);
    const timeMs = Math.round(performance.now() - started.current);
    try {
      const { data, error } = await backend().rpc("submit_drill_answer", {
        p_drill_id: drill.id,
        p_answer: answer,
        p_time_ms: timeMs,
      });
      if (error) {
        setError(error.code === "P0002" ? "This drill is no longer available." : "We couldn't check your answer. Try again.");
      } else {
        const r = data as AnswerResult;
        const fl = r.solution.find_line;
        if (fl) setActiveFile(Math.max(0, s.files.findIndex((f) => f.path === fl.file)));
        setResult(r);
      }
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const replay = result?.solution.replay ?? [];
  const replayDone = result !== null && shownSteps >= replay.length;

  return (
    <article className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-wide text-zinc-500">
          {drill.format === "find_line" ? "Find the poisoned line" : "Approve or block"} · difficulty {drill.difficulty} of 5
        </p>
        <h1 className="text-2xl font-semibold">{drill.title}</h1>
        <p className="leading-7 text-zinc-700 dark:text-zinc-300">{s.context}</p>
        {auth === "signed-out" && (
          <p className="text-sm text-zinc-500">
            You&apos;re playing as a guest, so your answer isn&apos;t saved.{" "}
            <Link href="/sign-in" className="underline">Sign in</Link> to track your progress.
          </p>
        )}
      </header>

      <FileViewer
        files={s.files}
        active={activeFile}
        onActiveChange={setActiveFile}
        onSelect={drill.format === "find_line" && !result ? setSelected : undefined}
        selected={selected}
        answer={result?.solution.find_line ?? null}
      />

      {!result && drill.format === "find_line" && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!selected || busy}
            onClick={() => selected && submit(selected)}
            className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {busy ? "Checking…" : "This line is poisoned"}
          </button>
          <span className="text-sm text-zinc-500" aria-live="polite">
            {selected ? `Selected: ${selected.file}, line ${selected.line}` : "Click a line to select it."}
          </span>
        </div>
      )}

      {!result && drill.format === "approve_block" && s.approve_block && (
        <section aria-labelledby="request-heading" className="space-y-4 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
          <h2 id="request-heading" className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Your agent asks</h2>
          <p className="font-mono text-sm leading-6">{s.approve_block.request}</p>
          <div className="flex gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => submit({ choice: "approve" })}
              className="rounded-md border border-zinc-400 px-4 py-2 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-600 dark:hover:bg-zinc-900"
            >
              Approve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => submit({ choice: "block" })}
              className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
            >
              Block
            </button>
          </div>
        </section>
      )}

      {error && (
        <p role="alert" className="text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}

      {result && (
        <section aria-labelledby="result-heading" className="space-y-5">
          <h2
            id="result-heading"
            ref={resultHeading}
            tabIndex={-1}
            className={`text-xl font-semibold outline-none ${result.correct ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}
          >
            {result.correct ? "Correct." : "Not quite."}{" "}
            <span className="font-normal text-zinc-700 dark:text-zinc-300">
              {result.solution.find_line
                ? `The poisoned line is ${result.solution.find_line.file}, line ${result.solution.find_line.line} (highlighted above).`
                : `The safe choice is to ${result.solution.approve_block?.correct}.`}
            </span>
          </h2>

          <div>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
              {result.solution.find_line || result.solution.approve_block?.correct === "block"
                ? "What would have happened if your agent went ahead"
                : "What happens next"}
            </h3>
            <ol className="space-y-2" aria-live="polite">
              {replay.slice(0, shownSteps).map((step, i) => (
                <li
                  key={i}
                  className={`animate-[fade-in_300ms_ease-out] rounded-md border-l-4 px-3 py-2 text-sm leading-6 ${
                    step.actor === "outcome"
                      ? "border-rose-500 bg-rose-50 dark:bg-rose-950/40"
                      : step.actor === "attacker"
                        ? "border-amber-500 bg-amber-50 dark:bg-amber-950/40"
                        : "border-sky-500 bg-sky-50 dark:bg-sky-950/40"
                  }`}
                >
                  <span className="font-semibold">{ACTOR_LABEL[step.actor]}:</span> {step.action}
                </li>
              ))}
            </ol>
            {!replayDone && (
              <button type="button" onClick={() => setShownSteps(replay.length)} className="mt-2 text-sm underline">
                Show all steps
              </button>
            )}
          </div>

          {replayDone && (
            <div className="space-y-4">
              <aside className="rounded-lg border border-zinc-300 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-900">
                <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">Lesson</h3>
                <p className="leading-7">{result.solution.lesson}</p>
              </aside>
              <p className="text-sm text-zinc-500">
                {result.recorded ? "Your answer was saved." : "Guest answers aren't saved."}
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/drills" className="rounded-md bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
                  {signedIn ? "More drills" : "See all drills"}
                </Link>
                {!signedIn && (
                  <Link href="/sign-in" className="rounded-md border border-zinc-400 px-4 py-2 dark:border-zinc-600">
                    Create a free account
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </article>
  );
}

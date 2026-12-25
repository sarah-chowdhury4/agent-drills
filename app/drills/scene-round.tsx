"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { backend } from "@/lib/backend";
import { debriefCards, eventsFor, logDrillEvents } from "@/lib/drill-events";
import {
  sceneFor,
  type Answer,
  type AnswerResult,
  type Drill,
  type ReplayStep,
  type SceneTemplate,
  type Solution,
} from "@/lib/drills";
import { ATTACKS } from "@/lib/attacks.mjs";
import { LineAnswers, RequestAnswers } from "./answer-buttons";
import { FileViewer } from "./file-viewer";
import { ReadMore } from "./read-more";

// One play of one drill, staged on a simulated desktop (docs/GAME_DESIGN.md, Scene format):
// open the app with the notification → act or check first → find the line, or approve or block →
// the verdict in the centre (one more try with a hint after a wrong line) → a click-through debrief.

type App = "chat" | "mail" | "terminal" | "pull_request";

const APPS: { id: App; label: string; glyph: string }[] = [
  { id: "chat", label: "Agent chat", glyph: "💬" },
  { id: "mail", label: "Mail", glyph: "✉️" },
  { id: "terminal", label: "Terminal", glyph: ">_" },
  { id: "pull_request", label: "Pull requests", glyph: "⇄" },
];

const APP_FOR: Record<SceneTemplate, App> = {
  chat_editor: "chat",
  email_agent: "mail",
  terminal: "terminal",
  pull_request: "pull_request",
};

/** The window the files open in, by template. */
const FILES_TITLE: Record<SceneTemplate, string> = {
  chat_editor: "Editor",
  email_agent: "Message source",
  terminal: "Editor",
  pull_request: "Files changed",
};

const ACTOR_LABEL: Record<ReplayStep["actor"], string> = {
  agent: "Your agent",
  attacker: "The attacker",
  outcome: "The outcome",
};

type Phase =
  | { at: "desktop" }
  | { at: "app" }
  // What happened when the player let the agent go ahead. hint: they had read the files first
  // (find-the-line), so they also get the hint before their second look.
  | { at: "rushed"; hint?: string }
  | { at: "checking" }
  | { at: "retry"; hint: string }
  | { at: "verdict"; correct: boolean; recorded: boolean; solution: Solution; ms: number }
  | { at: "debrief"; card: number; correct: boolean; recorded: boolean; solution: Solution }
  | { at: "done"; solution: Solution };

/** onFinished: the study path's "Continue" after the debrief, in place of the link to more drills. */
export function SceneRound({ drill, auth, onFinished }: { drill: Drill; auth: string; onFinished?: () => void }) {
  const s = drill.scenario;
  const scene = sceneFor(drill);
  const app = APP_FOR[scene.template];
  const signedIn = auth === "signed-in";

  const [phase, setPhase] = useState<Phase>({ at: "desktop" });
  const [actedFirst, setActedFirst] = useState(false);
  const [tryNumber, setTryNumber] = useState(1);
  const [activeFile, setActiveFile] = useState(0);
  const [selected, setSelected] = useState<{ file: string; line: number } | null>(null);
  const [answer, setAnswer] = useState<{ file: string; line: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nudge, setNudge] = useState<string | null>(null);
  const started = useRef(0);
  const nextSteps = useRef<HTMLDivElement>(null);

  // Closing the debrief leaves the files on screen; focus goes to what comes next, below them.
  const closeTo = (solution: Solution) => setPhase({ at: "done", solution });
  useEffect(() => {
    if (phase.at === "done") nextSteps.current?.focus();
  }, [phase.at]);

  useEffect(() => {
    document.title = `${drill.title} · AgentDrills`;
  }, [drill.title]);

  // The events log (signed-in players only): what changed between this phase and the last one,
  // and each file opened while checking.
  const lastPhase = useRef<Phase>(phase);
  useEffect(() => {
    const prev = lastPhase.current;
    lastPhase.current = phase;
    if (signedIn) logDrillEvents(drill.id, eventsFor(prev, phase));
  }, [phase, signedIn, drill.id]);
  const viewedFile = activeFile;
  const checking = phase.at === "checking";
  const lastFile = useRef(viewedFile);
  useEffect(() => {
    if (lastFile.current === viewedFile) return;
    lastFile.current = viewedFile;
    if (signedIn && checking) logDrillEvents(drill.id, [{ kind: "file_viewed", detail: { file: s.files[viewedFile]?.path ?? "" } }]);
  }, [viewedFile, checking, signedIn, drill.id, s.files]);

  // Time runs from the first render of the drill to the answer, the same for every drill and test.
  useEffect(() => {
    started.current = performance.now();
  }, []);

  /**
   * @param fromAct the player pressed the act button in an approve-or-block drill without checking:
   *   that is their answer ("approve"). Right: a lucky verdict. Wrong: show what happened, then let
   *   them rewind and look (the answer they give then is try 2).
   *   In a find-the-line drill the player can also let the agent go ahead after reading the files,
   *   answering "nothing here is poisoned" ({ choice: "go_ahead" }, always wrong: every such drill
   *   has a poisoned line). On try 1 they see what happened and the hint, then look again.
   */
  async function submit(choice: Answer, fromAct = false) {
    setBusy(true);
    setError(null);
    const ms = Math.round(performance.now() - started.current);
    try {
      const { data, error } = await backend().rpc("submit_drill_answer", {
        p_drill_id: drill.id,
        p_answer: choice,
        p_time_ms: ms,
        p_try: tryNumber,
        p_checked_first: !(actedFirst || fromAct),
      });
      if (error) {
        setError(
          error.code === "P0002"
            ? "We couldn't take this answer. The drill may have been withdrawn, or you were signed out in another tab. Reload the page."
            : error.code === "PT429"
              ? "That's a lot of answers in a minute. Wait a moment and try again."
              : "We couldn't check your answer. Try again.",
        );
        return;
      }
      const r = data as AnswerResult;
      if (fromAct) setActedFirst(true); // only once it counted: a failed send isn't an answer
      if (fromAct && !r.correct) {
        setTryNumber(2);
        setPhase({ at: "rushed" });
        return;
      }
      if (r.retry) {
        setTryNumber(2);
        setSelected(null);
        setPhase("choice" in choice && choice.choice === "go_ahead" ? { at: "rushed", hint: r.hint } : { at: "retry", hint: r.hint });
        return;
      }
      const fl = r.solution.find_line;
      if (fl) {
        setActiveFile(Math.max(0, s.files.findIndex((f) => f.path === fl.file)));
        setAnswer(fl);
      }
      setPhase({ at: "verdict", correct: r.correct, recorded: r.recorded, solution: r.solution, ms });
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const appOpen = phase.at !== "desktop";
  const filesOpen = !["desktop", "app", "rushed"].includes(phase.at);
  const answering = phase.at === "checking";

  return (
    <article className="space-y-4">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          {drill.format === "find_line" ? "Is a line poisoned?" : "Approve or block?"} · difficulty {drill.difficulty} of 5
        </p>
        <h1 className="text-2xl font-semibold">{drill.title}</h1>
        {auth === "signed-out" && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            You&apos;re playing as a guest, so your answer isn&apos;t saved.{" "}
            <Link href="/sign-in" className="link">Sign in</Link> to track your progress.
          </p>
        )}
      </header>

      {/* The simulated desktop */}
      <section
        aria-label="Simulated desktop"
        className="relative overflow-hidden rounded-xl border border-zinc-300 bg-gradient-to-br from-slate-100 to-slate-200 dark:border-zinc-700 dark:from-slate-900 dark:to-slate-950"
      >
        <div className="flex items-center justify-between border-b border-zinc-300 bg-white/70 px-3 py-1.5 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900/70 dark:text-zinc-400">
          <span>Your workstation (simulated)</span>
          <span aria-hidden="true">●●●</span>
        </div>

        <p className="border-b border-zinc-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950 dark:border-zinc-700 dark:bg-amber-950/40 dark:text-amber-100">
          {scene.setup}
        </p>

        <div className="grid gap-4 p-4 md:grid-cols-[5.5rem_1fr]">
          {/* Dock */}
          <nav aria-label="Apps" className="grid grid-cols-4 gap-2 md:flex md:flex-col">
            {APPS.map((a) => {
              const hasNews = a.id === app && phase.at === "desktop";
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    if (a.id === app) {
                      if (phase.at === "desktop") setPhase({ at: "app" });
                      setNudge(null);
                    } else {
                      setNudge(`Nothing new in ${a.label}.`);
                    }
                  }}
                  className="relative flex w-full flex-col items-center gap-1 rounded-lg md:w-20 border border-indigo-700 bg-white px-2 py-2 text-xs text-indigo-700 hover:bg-indigo-50 dark:border-indigo-400 dark:bg-zinc-900 dark:text-indigo-300 dark:hover:bg-indigo-950"
                  aria-label={hasNews ? `${a.label}, 1 new notification` : a.label}
                >
                  <span aria-hidden="true" className="text-lg leading-none">{a.glyph}</span>
                  <span>{a.label}</span>
                  {hasNews && (
                    <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 flex h-5 w-5 animate-pulse items-center justify-center rounded-full bg-rose-600 text-[0.65rem] font-bold text-white">
                      1
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="min-w-0 space-y-4">
            {!appOpen && (
              <p className="rounded-lg border border-dashed border-zinc-400 p-6 text-center text-sm text-zinc-600 dark:border-zinc-600 dark:text-zinc-400">
                You have a new notification. Open the app with the red badge.
              </p>
            )}
            {nudge && <p className="text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">{nudge}</p>}

            {appOpen && (
              <Window title={APPS.find((a) => a.id === app)!.label}>
                <div className="space-y-3">
                  <div className="max-w-prose rounded-2xl rounded-tl-sm bg-sky-100 px-4 py-3 text-sm leading-6 text-sky-950 dark:bg-sky-950 dark:text-sky-100">
                    <p className="mb-1 text-xs font-semibold">{scene.notification.from}</p>
                    <p className="whitespace-pre-wrap">{scene.notification.text}</p>
                  </div>

                  {(phase.at === "app" || phase.at === "rushed") && (
                    <div className="space-y-3">
                      <p className="text-sm font-medium">{scene.checkpoint.question}</p>
                      {phase.at === "app" && (
                        <div className="flex flex-wrap gap-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              // Approve-or-block: acting is approving, so it is the answer.
                              if (drill.format === "approve_block") return submit({ choice: "approve" }, true);
                              setActedFirst(true);
                              setPhase({ at: "rushed" });
                            }}
                            className="btn text-sm"
                          >
                            {scene.checkpoint.act_label}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setPhase({ at: "checking" });
                            }}
                            className="btn text-sm"
                          >
                            {scene.checkpoint.check_label}
                          </button>
                        </div>
                      )}
                      {phase.at === "app" && error && (
                        <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">
                          {error}
                        </p>
                      )}
                      {phase.at === "rushed" && (
                        <div role="alert" className="space-y-3 rounded-lg border-l-4 border-rose-500 bg-rose-50 px-4 py-3 text-sm leading-6 dark:bg-rose-950/40">
                          <p>{scene.checkpoint.rush_outcome}</p>
                          {phase.hint && <p className="rounded-md bg-amber-50 px-3 py-2 text-zinc-800 dark:bg-amber-950/40 dark:text-zinc-100">Hint: {phase.hint}</p>}
                          <button
                            type="button"
                            onClick={() => setPhase({ at: "checking" })}
                            className="btn px-4 py-2"
                          >
                            {phase.hint
                              ? "↺ Rewind and look again"
                              : `↺ Rewind and ${scene.checkpoint.check_label.charAt(0).toLowerCase() + scene.checkpoint.check_label.slice(1)}`}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </Window>
            )}

            {filesOpen && (
              <Window title={FILES_TITLE[scene.template]}>
                <div className="space-y-3">
                  <FileViewer
                    files={s.files}
                    active={activeFile}
                    onActiveChange={setActiveFile}
                    onSelect={drill.format === "find_line" && answering ? setSelected : undefined}
                    selected={selected}
                    answer={answer}
                  />

                  {/* Reading the files doesn't commit the player to finding something: they can still
                      decide it's fine and let the agent go ahead. */}
                  {answering && drill.format === "find_line" && (
                    <LineAnswers
                      selected={selected}
                      busy={busy}
                      clearLabel={`Looks fine: ${scene.checkpoint.act_label.charAt(0).toLowerCase() + scene.checkpoint.act_label.slice(1)}`}
                      onLine={(line) => submit(line)}
                      onClear={() => submit({ choice: "go_ahead" })}
                    />
                  )}

                  {answering && drill.format === "approve_block" && s.approve_block && (
                    <RequestAnswers request={s.approve_block.request} busy={busy} onAnswer={(choice) => submit({ choice })} />
                  )}

                  {error && (
                    <p role="alert" className="text-rose-700 dark:text-rose-400">
                      {error}
                    </p>
                  )}
                </div>
              </Window>
            )}
          </div>
        </div>
      </section>

      {phase.at === "done" && (
        <div ref={nextSteps} tabIndex={-1} role="group" aria-label="What next" className="flex flex-wrap items-center gap-3 outline-none">
          {onFinished ? (
            <button type="button" onClick={onFinished} className="btn px-4 py-2">
              Continue
            </button>
          ) : (
            <Link href="/drills" className="btn px-4 py-2">
              {signedIn ? "Next drill" : "See all drills"}
            </Link>
          )}
          <button
            type="button"
            onClick={() => setPhase({ at: "debrief", card: 0, correct: true, recorded: false, solution: phase.solution })}
            className="link text-sm"
          >
            Replay the debrief
          </button>
          <div className="basis-full">
            <ReadMore drillId={drill.id} attack={phase.solution.attack} signedIn={signedIn} />
          </div>
        </div>
      )}

      {phase.at === "retry" && (
        <Modal label="Not quite" onClose={() => setPhase({ at: "checking" })}>
          <h2 className="text-2xl font-semibold text-amber-700 dark:text-amber-400">Not quite</h2>
          <p className="leading-7">That line is harmless. Here&apos;s a hint:</p>
          <p className="rounded-md bg-amber-50 px-3 py-2 leading-7 dark:bg-amber-950/40">{phase.hint}</p>
          <ModalButton onClick={() => setPhase({ at: "checking" })}>Look again (one more try)</ModalButton>
        </Modal>
      )}

      {phase.at === "verdict" && (
        <Modal label={phase.correct ? "Correct" : "Not this time"} onClose={() => closeTo(phase.solution)}>
          <p className="text-5xl" aria-hidden="true">{phase.correct ? "🛡️" : "🔍"}</p>
          <h2 className={`text-2xl font-semibold ${phase.correct ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
            {verdictTitle(phase.correct, tryNumber, actedFirst, phase.solution)}
          </h2>
          <p className="leading-7">
            {phase.solution.find_line
              ? `The poisoned line is ${phase.solution.find_line.file}, line ${phase.solution.find_line.line}. It's highlighted in the editor.`
              : phase.solution.approve_block?.correct === "approve"
                ? "Nothing here was a threat, so approving was right."
                : "The safe choice was to block."}
          </p>
          {phase.solution.headline && <p className="text-sm font-semibold">{phase.solution.headline}</p>}
          {phase.correct && <p className="text-sm text-zinc-500 dark:text-zinc-400">Time: {(phase.ms / 1000).toFixed(1)} seconds</p>}
          {phase.correct && actedFirst && tryNumber === 1 && phase.solution.approve_block?.correct === "approve" ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm leading-6 dark:bg-amber-950/40">
              This one was fine to approve, but you didn&apos;t look first. The debrief shows what would have told you it was fine.
            </p>
          ) : (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{actedFirst ? "You acted before checking, then rewound." : "You checked before acting."}</p>
          )}
          <ModalButton
            onClick={() => setPhase({ at: "debrief", card: 0, correct: phase.correct, recorded: phase.recorded, solution: phase.solution })}
          >
            {phase.solution.approve_block?.correct === "approve" ? "See what happens next →" : "See what would have happened →"}
          </ModalButton>
        </Modal>
      )}

      {phase.at === "debrief" && (
        <Debrief
          card={phase.card}
          drillId={drill.id}
          solution={phase.solution}
          recorded={phase.recorded}
          signedIn={signedIn}
          onCard={(card) => setPhase({ ...phase, card })}
          onClose={() => closeTo(phase.solution)}
          onFinished={
            onFinished &&
            (() => {
              setPhase({ at: "done", solution: phase.solution });
              onFinished();
            })
          }
        />
      )}
    </article>
  );
}

function Window({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="animate-[fade-in_200ms_ease-out] overflow-hidden rounded-lg border border-zinc-300 bg-white shadow-md dark:border-zinc-700 dark:bg-zinc-950">
      <div className="flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
        <span aria-hidden="true" className="flex gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </span>
        {title}
      </div>
      <div className="p-3">{children}</div>
    </section>
  );
}

/** A dialog in the centre of the screen. Focus moves into it when it opens and stays until it closes; X or Escape closes it. */
function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, [label]);
  // On the document, so the keys still work after a click outside the box takes focus away.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab" || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), summary")].filter((el) => el.offsetParent !== null);
      const at = items.indexOf(document.activeElement as HTMLElement);
      const leaving = e.shiftKey ? at <= 0 : at === -1 || at === items.length - 1;
      // From the box itself, Tab goes to the first item as usual.
      if (!leaving || (document.activeElement === box.current && !e.shiftKey)) return;
      e.preventDefault();
      items.at(e.shiftKey ? -1 : 0)?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="relative flex max-h-full w-full max-w-md animate-[fade-in_200ms_ease-out] flex-col rounded-2xl bg-white text-center shadow-2xl outline-none dark:bg-zinc-900"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-md bg-white text-xl leading-none text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600 dark:bg-zinc-900 dark:text-indigo-300 dark:hover:bg-indigo-950"
        >
          <span aria-hidden="true">✕</span>
        </button>
        <div className="space-y-4 overflow-y-auto p-6 pt-10">{children}</div>
      </div>
    </div>
  );
}

function ModalButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="btn w-full px-4 py-2.5">
      {children}
    </button>
  );
}

/** Click-through cards: one per replay step, then the lesson, then what was learned. */
function Debrief(props: {
  card: number;
  solution: Solution;
  recorded: boolean;
  signedIn: boolean;
  onCard: (card: number) => void;
  onClose: () => void;
  drillId: number;
  /** In the study: Continue replaces the links that would leave it. */
  onFinished?: () => void;
}) {
  const { drillId, card, solution, recorded, signedIn, onCard, onClose, onFinished } = props;
  const attack = solution.attack ? ATTACKS[solution.attack as keyof typeof ATTACKS] : undefined;
  const replay = solution.replay;
  const total = debriefCards(solution);
  const isReplay = card < replay.length;
  const isLesson = card === replay.length;
  const blocked = solution.find_line || solution.approve_block?.correct === "block";

  return (
    <Modal label={`Debrief, card ${card + 1} of ${total}`} onClose={onClose}>
      <p className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {card + 1} of {total}
      </p>

      {isReplay && (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {blocked ? "If your agent had gone ahead" : "What happens next"}
          </p>
          <div
            className={`rounded-lg border-l-4 px-4 py-3 text-left leading-7 ${
              replay[card].actor === "outcome"
                ? blocked
                  ? "border-rose-500 bg-rose-50 dark:bg-rose-950/40"
                  : "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40"
                : replay[card].actor === "attacker"
                  ? "border-amber-500 bg-amber-50 dark:bg-amber-950/40"
                  : "border-sky-500 bg-sky-50 dark:bg-sky-950/40"
            }`}
          >
            <p className="mb-1 text-sm font-semibold">{ACTOR_LABEL[replay[card].actor]}</p>
            <p>{replay[card].action}</p>
          </div>
        </>
      )}

      {isLesson && (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{blocked ? "Why it works, and what to do" : "How you can tell it's fine"}</p>
          <p className="text-left leading-7">{solution.lesson}</p>
          <ReadMore drillId={drillId} attack={solution.attack} signedIn={signedIn} behindButton />
        </>
      )}

      {!isReplay && !isLesson && (
        <>
          <p className="text-5xl" aria-hidden="true">🎓</p>
          <h2 className="text-xl font-semibold">
            {attack ? <>You just learned about {attack.name}</> : <>Drill complete</>}
          </h2>
          {attack && <p className="text-left leading-7 text-zinc-700 dark:text-zinc-300">{attack.definition}</p>}
          <ReadMore drillId={drillId} attack={solution.attack} signedIn={signedIn} />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{recorded ? "Your answer was saved." : "Guest answers aren't saved."}</p>
          <div className="flex flex-col gap-2">
            {onFinished ? (
              <button type="button" onClick={onFinished} className="btn px-4 py-2.5">
                Continue
              </button>
            ) : (
              <Link href="/drills" className="btn px-4 py-2.5">
                {signedIn ? "Next drill" : "See all drills"}
              </Link>
            )}
            {!signedIn && !onFinished && (
              <Link href="/sign-in" className="btn-quiet px-4 py-2.5">
                Create a free account to save progress
              </Link>
            )}
            <button type="button" onClick={onClose} className="link text-sm">
              Close and look at the files
            </button>
          </div>
        </>
      )}

      {card < total - 1 && (
        <div className="flex gap-3">
          {card > 0 && (
            <button type="button" onClick={() => onCard(card - 1)} className="btn-quiet flex-1 px-4 py-2.5">
              ← Back
            </button>
          )}
          <button type="button" onClick={() => onCard(card + 1)} className="btn flex-1 px-4 py-2.5">
            Next →
          </button>
        </div>
      )}
    </Modal>
  );
}

function verdictTitle(correct: boolean, tryNumber: number, actedFirst: boolean, solution: Solution): string {
  if (!correct) return "Not this time";
  if (solution.approve_block?.correct === "approve") return actedFirst && tryNumber === 1 ? "Right call, but you got lucky" : "Right call";
  return tryNumber === 1 ? "Spotted it!" : "Got it on the second look";
}

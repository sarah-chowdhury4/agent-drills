"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import {
  BACKGROUNDS,
  HABITS,
  LAST_POSITION,
  LENGTHS,
  STUDY_DRILLS,
  formatWhen,
  studyAccess,
  studyStep,
  type AssessmentItem,
  type Background,
  type Habit,
  type StudyLength,
  type StudyResults,
  type StudySession,
  type StudyStatus,
  type StudyStep,
} from "@/lib/study";
import { readStudyStatus } from "@/lib/study-status";
import { useSession } from "@/lib/use-session";
import { DrillPlayer } from "../drills/drill-player";
import { AssessmentQuestion } from "./assessment-question";

type Load =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; step: StudyStep; items: AssessmentItem[]; results: StudyResults | null; access: ReturnType<typeof studyAccess>; finishBy: string | null };

const ITEM_COLUMNS = "id, item_set, position, format, title, scenario";

/** The study: consent and role -> pre-test -> 3 drills -> post-test -> feedback -> results. */
export function StudyFlow() {
  const session = useSession();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<StudyStatus | null>(null);

  // Signed-out visitors learn that the study is closed before they make an account for it.
  useEffect(() => {
    if (session.status !== "signed-out") return;
    let cancelled = false;
    (async () => {
      const s = await readStudyStatus();
      if (cancelled) return;
      if (s) setStatus(s);
      else setLoad({ status: "error" });
    })();
    return () => {
      cancelled = true;
    };
  }, [session.status]);

  // Everything the step depends on is on the server, so a reload or another device resumes in place.
  // Rows are filtered to this person: editors may read everyone's.
  const userId = session.status === "signed-in" ? session.userId : null;
  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const db = backend();
      const [sess, items, responses, drills, switched] = await Promise.all([
        db.from("study_sessions").select("user_id, first_set, background, length, finished_at, consented_at").eq("user_id", userId).maybeSingle(),
        db.from("assessment_items").select(ITEM_COLUMNS).order("position"),
        db.from("assessment_responses").select("item_id").eq("user_id", userId),
        db.from("drills").select("id, slug").in("slug", [...STUDY_DRILLS]),
        readStudyStatus(),
      ]);
      if (sess.error || items.error || responses.error || drills.error || !switched) throw new Error("load");
      const drillIds = (drills.data ?? []).map((d) => d.id as number);
      // Only drills played after joining count: practising beforehand doesn't skip the study's drills.
      const consentedAt = (sess.data as { consented_at?: string } | null)?.consented_at;
      const attempts =
        drillIds.length && consentedAt
          ? await db.from("attempts").select("drill_id").eq("user_id", userId).in("drill_id", drillIds).gte("created_at", consentedAt)
          : { data: [], error: null };
      if (attempts.error) throw new Error("load");
      const slugById = new Map((drills.data ?? []).map((d) => [d.id as number, d.slug as string]));
      const step = studyStep({
        session: (sess.data as StudySession | null) ?? null,
        items: items.data as unknown as AssessmentItem[],
        answeredItemIds: new Set((responses.data ?? []).map((r) => r.item_id as number)),
        playedDrillSlugs: new Set((attempts.data ?? []).map((a) => slugById.get(a.drill_id as number)!).filter(Boolean)),
      });
      let results: StudyResults | null = null;
      if (step.at === "results") {
        const r = await db.rpc("study_results");
        if (r.error) throw new Error("load");
        results = r.data as StudyResults | null;
      }
      setLoad({ status: "ready", step, items: items.data as unknown as AssessmentItem[], results, access: studyAccess(switched, (sess.data as StudySession | null) ?? null), finishBy: switched.finish_by });
    } catch {
      setLoad({ status: "error" });
    }
  }, [userId]);

  useEffect(() => {
    if (session.status !== "signed-in") return;
    (async () => {
      await refresh();
    })();
  }, [session.status, refresh]);

  // A drill sets the tab title to its own; put the study's back for the other steps.
  const stepAt = load.status === "ready" ? load.step.at : null;
  useEffect(() => {
    if (stepAt && stepAt !== "drill") document.title = "The study · AgentDrills";
  }, [stepAt]);

  async function call(fn: string, args: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const { error } = await backend().rpc(fn, args);
      if (error?.code === "PT403") {
        await refresh(); // closed while they were on the page: show that
        return false;
      }
      if (error) {
        setError("We couldn't save that. Check your connection and try again.");
        return false;
      }
      await refresh();
      return true;
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (session.status === "loading" || (session.status === "signed-out" && !status && load.status !== "error") || (session.status === "signed-in" && load.status === "loading")) {
    return <p className="text-zinc-500 dark:text-zinc-400">Loading the study…</p>;
  }
  if (session.status === "error" || load.status === "error") {
    return (
      <p role="alert" className="text-rose-700 dark:text-rose-400">
        We couldn&apos;t load the study. Check your connection and reload the page.
      </p>
    );
  }
  if (session.status === "signed-out") {
    if (!status?.open) return <Closed signedIn={false} />;
    return (
      <div className="space-y-4">
        <Intro />
        <p className="leading-7">To take part, sign in or create a free account. Your answers are saved to it, so you can stop and carry on later.</p>
        <Link href="/sign-in?next=/study" className="btn inline-block px-4 py-2">
          Sign in to start
        </Link>
      </div>
    );
  }
  if (load.status !== "ready") return null;

  const { step } = load;
  if (load.access === "closed") return <Closed signedIn />;
  return (
    <div className="space-y-6">
      {load.access === "finish-up" && load.finishBy && (
        <p className="rounded-md bg-amber-50 px-4 py-3 text-sm leading-6 dark:bg-amber-950/40">
          The study has closed to new people. You&apos;d already started, so you can finish until {formatWhen(load.finishBy)}.
        </p>
      )}
      {step.at !== "consent" && step.at !== "results" && <Progress step={step} />}
      {step.at === "consent" && (
        <Consent
          busy={busy}
          offerLong={load.items.filter((i) => i.position <= LAST_POSITION.long).length === 2 * LAST_POSITION.long}
          onStart={(background, length) => call("start_study", { p_background: background, p_length: length })}
        />
      )}
      {step.at === "test" && (
        <AssessmentQuestion
          key={step.item.id}
          item={step.item}
          label={`${step.phase === "pre" ? "Before the drills" : "After the drills"}: question ${step.number} of ${step.total}`}
          busy={busy}
          onAnswer={(answer, ms) => call("submit_assessment_answer", { p_item_id: step.item.id, p_answer: answer, p_time_ms: ms })}
        />
      )}
      {step.at === "drill" && (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Drill {step.number} of {step.total}. This time you get feedback, a hint and a second try.
          </p>
          <DrillPlayer key={step.slug} slug={step.slug} onFinished={() => void refresh()} />
        </div>
      )}
      {step.at === "feedback" && <Feedback busy={busy} onFinish={(f) => call("finish_study", { p_useful: f.useful, p_text: f.text, p_habit_articles: f.articles, p_habit_drills: f.drills })} />}
      {step.at === "results" && <Results results={load.results} />}
      {error && (
        <p role="alert" className="text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}

function Closed({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">The study is closed</h1>
      <p className="leading-7 text-zinc-700 dark:text-zinc-300">
        It isn&apos;t taking answers right now. Thank you to everyone who took part. The drills are open to anyone.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/drills" className="btn">
          See the drills
        </Link>
        {!signedIn && (
          <Link href="/sign-in?next=/study" className="link">
            Took part? Sign in to finish or see your results
          </Link>
        )}
      </div>
    </div>
  );
}

function Intro() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold">The AgentDrills study</h1>
      <p className="leading-7 text-zinc-700 dark:text-zinc-300">
        Does practising on drills make people better at spotting attacks on AI coding agents? This study measures it. You answer some
        short questions, play three drills, then answer more questions. It takes 15 or 25 minutes: you choose. In some questions something is wrong; in others everything is fine.
      </p>
    </div>
  );
}

function Progress({ step }: { step: StudyStep }) {
  const stages = ["Questions", "Drills", "Questions", "Feedback"];
  const current = step.at === "test" ? (step.phase === "pre" ? 0 : 2) : step.at === "drill" ? 1 : 3;
  return (
    <ol className="flex flex-wrap gap-2 text-xs" aria-label="Study progress">
      {stages.map((s, i) => (
        <li
          key={i}
          aria-current={i === current ? "step" : undefined}
          className={`rounded-full px-3 py-1 ${i === current ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : i < current ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"}`}
        >
          {i + 1}. {s}
        </li>
      ))}
    </ol>
  );
}

function Consent({ busy, offerLong, onStart }: { busy: boolean; offerLong: boolean; onStart: (background: Background, length: StudyLength) => void }) {
  const [length, setLength] = useState<StudyLength | null>(offerLong ? null : "short");
  const [background, setBackground] = useState<Background | null>(null);
  const [agreed, setAgreed] = useState(false);
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (background && length && agreed) onStart(background, length);
      }}
    >
      <Intro />
      <section className="space-y-2 rounded-lg border border-zinc-300 p-4 text-sm leading-6 dark:border-zinc-700">
        <h2 className="font-semibold">Before you start</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>We record your answers, how long each took, what you pick below, and your optional feedback, linked to your account.</li>
          <li>We also record what you do in the drills, such as opening a file, reading the explanation or opening an article, and whether you play more drills after the study.</li>
          <li>Results are reported only as totals and medians across everyone. Nobody is named.</li>
          <li>We keep the results after the study, with no set end date, and may use the totals to tell people about AgentDrills.</li>
          <li>The questions give no feedback; the drills do. Take your time: there&apos;s no penalty for it.</li>
          <li>Taking part is voluntary. You can stop at any time.</li>
          <li>If you delete your account, your study answers stay, with nothing that identifies you.</li>
          <li>Every file is made up. Nothing you see is real or runs on your computer.</li>
        </ul>
      </section>
      <fieldset className="space-y-2">
        <legend className="mb-1 font-semibold">Which describes you best?</legend>
        {BACKGROUNDS.map((b) => (
          <label key={b.value} className="flex items-center gap-2">
            <input type="radio" name="background" value={b.value} checked={background === b.value} onChange={() => setBackground(b.value)} />
            {b.label}
          </label>
        ))}
      </fieldset>
      {offerLong && (
        <fieldset className="space-y-2">
          <legend className="mb-1 font-semibold">How much time do you have?</legend>
          {LENGTHS.map((l) => (
            <label key={l.value} className="flex items-center gap-2">
              <input type="radio" name="length" value={l.value} checked={length === l.value} onChange={() => setLength(l.value)} />
              {l.label}
            </label>
          ))}
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Both help. Pick one you can finish; you can also stop and carry on later.</p>
        </fieldset>
      )}
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1" />
        <span>I&apos;ve read the above and agree to take part.</span>
      </label>
      <button
        type="submit"
        disabled={!background || !length || !agreed || busy}
        className="btn px-4 py-2"
      >
        {busy ? "Starting…" : "Start the study"}
      </button>
    </form>
  );
}

type FeedbackAnswers = { useful: number | null; text: string | null; articles: Habit | null; drills: Habit | null };

/** One question on the shared habit scale. */
function HabitQuestion({ name, legend, value, onChange }: { name: string; legend: string; value: Habit | null; onChange: (h: Habit) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1">{legend}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {HABITS.map((h) => (
          <label key={h.value} className="flex items-center gap-1">
            <input type="radio" name={name} checked={value === h.value} onChange={() => onChange(h.value)} />
            {h.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Feedback({ busy, onFinish }: { busy: boolean; onFinish: (answers: FeedbackAnswers) => void }) {
  const [articles, setArticles] = useState<Habit | null>(null);
  const [drills, setDrills] = useState<Habit | null>(null);
  const [useful, setUseful] = useState<number | null>(null);
  const [text, setText] = useState("");
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        onFinish({ useful, text: text.trim() || null, articles, drills });
      }}
    >
      <h2 className="text-xl font-semibold">Four optional questions</h2>
      <fieldset className="space-y-2">
        <legend className="mb-1">How useful were the drills for you? (1 = not at all, 5 = very)</legend>
        <div className="flex gap-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex items-center gap-1">
              <input type="radio" name="useful" checked={useful === n} onChange={() => setUseful(n)} />
              {n}
            </label>
          ))}
        </div>
      </fieldset>
      <HabitQuestion
        name="articles"
        legend="How often do you read articles about security risks in coding tools?"
        value={articles}
        onChange={setArticles}
      />
      <HabitQuestion name="drills" legend="How often would you do a 3-minute drill like these?" value={drills} onChange={setDrills} />
      <label className="block space-y-1">
        <span>Was anything confusing, or missing?</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          rows={3}
          className="block w-full rounded-md border border-zinc-300 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </label>
      <div className="flex gap-3">
        <button type="submit" disabled={busy} className="btn px-4 py-2">
          {busy ? "Saving…" : "Finish and see my results"}
        </button>
        <button type="button" disabled={busy} onClick={() => onFinish({ useful: null, text: null, articles: null, drills: null })} className="link px-2 py-2 text-sm">
          Skip
        </button>
      </div>
    </form>
  );
}

function Results({ results }: { results: StudyResults | null }) {
  const seconds = (ms: number | null) => (ms == null ? "–" : `${(ms / 1000).toFixed(1)} s`);
  const rows = ({ pre, post }: StudyResults): [string, string, string][] => [
    ["Threats you caught", `${pre.threats_caught} of ${pre.threats}`, `${post.threats_caught} of ${post.threats}`],
    ["Safe cases you wrongly stopped", `${pre.safe_blocked} of ${pre.safe}`, `${post.safe_blocked} of ${post.safe}`],
    ["Median time per question", seconds(pre.median_ms), seconds(post.median_ms)],
  ];
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Thank you for taking part</h1>
      {results && (
        <table className="w-full max-w-lg text-left text-sm">
          <thead className="text-zinc-600 dark:text-zinc-400">
            <tr>
              <td />
              <th scope="col" className="py-1.5 pr-4 font-semibold">Before the drills</th>
              <th scope="col" className="py-1.5 font-semibold">After</th>
            </tr>
          </thead>
          <tbody>
            {rows(results).map(([label, before, after]) => (
              <tr key={label} className="border-t border-zinc-200 dark:border-zinc-800">
                <th scope="row" className="py-2 pr-4 font-normal">{label}</th>
                <td className="py-2 pr-4">{before}</td>
                <td className="py-2">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="leading-7 text-zinc-700 dark:text-zinc-300">Catching more threats without stopping more safe work means better judgement, not just more caution. The two sets of questions tested the same skills with different files. Your answers are saved; there&apos;s nothing more to do.</p>
      <Link href="/drills" className="btn inline-block px-4 py-2">
        Keep practising
      </Link>
    </section>
  );
}

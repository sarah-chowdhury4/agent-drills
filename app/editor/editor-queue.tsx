"use client";

import Link from "next/link";
import { ATTACKS, ATTACK_IDS } from "@/lib/attacks.mjs";
import { useCallback, useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import type { DrillFile, PublicScenario, Scene, Solution } from "@/lib/drills";
import { useSession } from "@/lib/use-session";
import { joinDrill, splitDrill, validateDrill } from "@/scripts/lib/drill-rules.mjs";
import { BasedOn } from "../drills/based-on";
import { FileViewer } from "../drills/file-viewer";
import { AutoPublished, type AutoDrill } from "./auto-published";

type DraftRow = {
  id: number;
  slug: string;
  format: "find_line" | "approve_block";
  title: string;
  difficulty: number;
  is_hero: boolean;
  status: string;
  tool_slugs: string[];
  atlas_ids: string[];
  scenario: PublicScenario;
  source_item_id: number | null;
  news_topic: string | null;
  created_at: string;
};
type Source = { id: number; source: string; source_id: string; url: string; summary: string };
type Run = { id: number; started_at: string; model_id: string; drafted: number; published: number; rejected: number; failed: number; cost_usd: number; ok: boolean | null };
type Check = { drill_id: number; outcome: "published" | "held"; reasons: string[] };
type Draft = { row: DraftRow; solution: Solution; source: Source | null; check: Check | null };

type Load = { status: "loading" } | { status: "ready"; drafts: Draft[]; live: AutoDrill[]; runs: Run[]; spread: Spread } | { status: "error"; message: string };

const DRAFT_COLUMNS = "id, slug, format, title, difficulty, is_hero, status, tool_slugs, atlas_ids, scenario, source_item_id, news_topic, created_at";

/**
 * Drafts the weekly job held back, for an editor to preview, edit, approve or reject, and the drills
 * it published by itself, to unpublish. RLS lets only editors read them.
 */
export function EditorQueue() {
  const session = useSession();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const isEditor = session.status === "signed-in" && session.role === "editor";

  const refresh = useCallback(async () => {
    try {
      const db = backend();
      const drills = await db.from("drills").select(DRAFT_COLUMNS).eq("status", "draft").order("created_at", { ascending: true });
      if (drills.error) throw drills.error;
      const rows = drills.data as DraftRow[];
      const ids = rows.map((r) => r.id);
      const sourceIds = rows.map((r) => r.source_item_id).filter((x): x is number => x !== null);
      const [solutions, sources, runs, all, checks, live] = await Promise.all([
        ids.length ? db.from("drill_solutions").select("drill_id, solution").in("drill_id", ids) : Promise.resolve({ data: [], error: null }),
        sourceIds.length ? db.from("source_items").select("id, source, source_id, url, summary").in("id", sourceIds) : Promise.resolve({ data: [], error: null }),
        db.from("generate_runs").select("id, started_at, model_id, drafted, published, rejected, failed, cost_usd, ok").order("started_at", { ascending: false }).limit(5),
        db.from("drills").select("status, format, drill_solutions(solution)").neq("status", "rejected"),
        ids.length ? db.from("drill_checks").select("drill_id, outcome, reasons").in("drill_id", ids) : Promise.resolve({ data: [], error: null }),
        db
          .from("drills")
          .select("id, slug, title, published_at, drill_checks!inner(outcome)")
          .eq("status", "approved")
          .eq("drill_checks.outcome", "published")
          .order("published_at", { ascending: false }),
      ]);
      for (const r of [solutions, sources, runs, all, checks, live]) if (r.error) throw r.error;
      const solutionBy = new Map((solutions.data as { drill_id: number; solution: Solution }[]).map((s) => [s.drill_id, s.solution]));
      const sourceBy = new Map((sources.data as Source[]).map((s) => [s.id, s]));
      const checkBy = new Map((checks.data as Check[]).map((c) => [c.drill_id, c]));
      const drafts = rows
        .filter((r) => solutionBy.has(r.id))
        .map((row) => ({ row, solution: solutionBy.get(row.id)!, source: row.source_item_id ? (sourceBy.get(row.source_item_id) ?? null) : null, check: checkBy.get(row.id) ?? null }));
      setLoad({ status: "ready", drafts, live: live.data as unknown as AutoDrill[], runs: runs.data as Run[], spread: spreadOf(all.data as SpreadRow[]) });
      setSelectedId((current) => (current && drafts.some((d) => d.row.id === current) ? current : (drafts[0]?.row.id ?? null)));
    } catch {
      setLoad({ status: "error", message: "We couldn't load the queue. Check your connection and reload the page." });
    }
  }, []);

  useEffect(() => {
    if (!isEditor) return;
    (async () => {
      await refresh();
    })();
  }, [isEditor, refresh]);

  if (session.status === "loading") return <p className="text-zinc-500 dark:text-zinc-400">Checking sign-in…</p>;
  if (session.status !== "signed-in") {
    return (
      <p>
        This page is for editors. <Link href="/sign-in" className="link">Sign in</Link> first.
      </p>
    );
  }
  if (!isEditor) return <p>This page is for editors. Your account is a player account.</p>;
  if (load.status === "loading") return <p className="text-zinc-500 dark:text-zinc-400">Loading drafts…</p>;
  if (load.status === "error") return <p role="alert" className="text-rose-700 dark:text-rose-400">{load.message}</p>;

  const selected = load.drafts.find((d) => d.row.id === selectedId) ?? null;
  return (
    <div className="space-y-8">
      {load.drafts.length === 0 ? (
        <p className="rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
          No drafts waiting. The weekly job (<code>npm run generate</code>) publishes drills that pass its review; one that doesn&apos;t waits here.
        </p>
      ) : (
        <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
          <nav aria-label="Drafts">
            <h2 className="mb-2 text-sm font-semibold text-zinc-600 dark:text-zinc-400">{load.drafts.length} waiting</h2>
            <ul className="space-y-1">
              {load.drafts.map((d) => (
                <li key={d.row.id}>
                  <button
                    type="button"
                    aria-current={d.row.id === selectedId ? "true" : undefined}
                    onClick={() => setSelectedId(d.row.id)}
                    className={`w-full rounded-md px-3 py-2 text-left text-sm ${
                      d.row.id === selectedId ? "bg-zinc-200 dark:bg-zinc-800" : "hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    }`}
                  >
                    <span className="block font-medium">{d.row.title}</span>
                    <span className="text-xs text-zinc-600 dark:text-zinc-400">
                      {d.row.format === "find_line" ? "Find the line" : "Approve or block"} · {d.row.created_at.slice(0, 10)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {selected && <DraftReview key={selected.row.id} draft={selected} onDone={refresh} />}
        </div>
      )}
      <AutoPublished drills={load.live} onChange={refresh} />
      <ContentSpread spread={load.spread} />
      <RecentRuns runs={load.runs} />
    </div>
  );
}

function RecentRuns({ runs }: { runs: Run[] }) {
  if (!runs.length) return null;
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Recent drafting runs</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-zinc-600 dark:text-zinc-400">
            <tr>
              <th className="py-1 pr-4 font-medium">Started</th>
              <th className="py-1 pr-4 font-medium">Model</th>
              <th className="py-1 pr-4 font-medium">Drafted</th>
              <th className="py-1 pr-4 font-medium">Published</th>
              <th className="py-1 pr-4 font-medium">Rejected</th>
              <th className="py-1 pr-4 font-medium">Failed</th>
              <th className="py-1 pr-4 font-medium">Cost (est.)</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="py-1 pr-4">{r.started_at.slice(0, 16).replace("T", " ")}</td>
                <td className="py-1 pr-4 font-mono text-xs">{r.model_id}</td>
                <td className="py-1 pr-4">{r.drafted}</td>
                <td className="py-1 pr-4">{r.published}</td>
                <td className="py-1 pr-4">{r.rejected}</td>
                <td className="py-1 pr-4">{r.failed}</td>
                <td className="py-1 pr-4">${Number(r.cost_usd).toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type Status = { kind: "idle" } | { kind: "busy" } | { kind: "error"; lines: string[] } | { kind: "ok"; text: string };

const NOT_UPDATED = "The drill was not updated. Is your account still an editor?";

function DraftReview({ draft, onDone }: { draft: Draft; onDone: () => Promise<void> }) {
  const [authored, setAuthored] = useState(() => joinDrill(draft.row, draft.solution));
  const [json, setJson] = useState(() => JSON.stringify(authored, null, 2));
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [activeFile, setActiveFile] = useState(0);
  const s = authored.scenario;

  /** Saves a drill and its answer. The answer goes first, so a drill never goes live with an old one. */
  async function writeDrill(drill: typeof authored, newStatus: "draft" | "approved") {
    const problems = validateDrill({ ...drill, status: newStatus });
    if (problems.length) return problems;
    const { row, solution } = splitDrill({ ...drill, status: newStatus, is_hero: false });
    const sol = await backend().from("drill_solutions").update({ solution }).eq("drill_id", draft.row.id).select("drill_id");
    if (sol.error || !sol.data?.length) return [sol.error?.message ?? NOT_UPDATED];
    return updateRow({ ...row, ...(newStatus === "approved" ? { published_at: new Date().toISOString() } : {}) });
  }

  async function updateRow(fields: Record<string, unknown>): Promise<string[]> {
    const update = await backend().from("drills").update(fields).eq("id", draft.row.id).select("id");
    return update.error || !update.data?.length ? [update.error?.message ?? NOT_UPDATED] : [];
  }

  async function saveNote(): Promise<string[]> {
    if (!note.trim()) return [];
    const review = await backend().from("drill_reviews").upsert({ drill_id: draft.row.id, note: note.trim() }, { onConflict: "drill_id" });
    return review.error ? [review.error.message] : [];
  }

  function parseJson() {
    try {
      const parsed: unknown = JSON.parse(json);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as typeof authored;
      setStatus({ kind: "error", lines: ["The JSON must be one drill: an object in { }."] });
      return null;
    } catch (e) {
      setStatus({ kind: "error", lines: [`Not valid JSON: ${(e as Error).message}`] });
      return null;
    }
  }

  async function act(kind: "save" | "approve" | "reject") {
    let drill = authored;
    // Rejecting keeps the drill as it was: half-finished edits don't matter then.
    if (editing && kind !== "reject") {
      const parsed = parseJson();
      if (!parsed) return;
      drill = parsed;
    }
    if (kind === "reject" && !note.trim()) {
      setStatus({ kind: "error", lines: ["Add a note saying why, so the next prompt can improve."] });
      return;
    }
    setStatus({ kind: "busy" });
    let problems: string[];
    try {
      problems = await saveNote();
      if (!problems.length) problems = kind === "reject" ? await updateRow({ status: "rejected" }) : await writeDrill(drill, kind === "save" ? "draft" : "approved");
    } catch {
      problems = ["We couldn't reach the server. Check your connection and try again."];
    }
    // The client reports a dropped connection as an error message rather than throwing.
    if (problems.length) return setStatus({ kind: "error", lines: problems.map((p) => (/failed to fetch|networkerror|load failed/i.test(p) ? "We couldn't reach the server. Check your connection and try again." : p)) });
    if (kind === "save") {
      setAuthored(drill);
      setEditing(false);
      setActiveFile(0);
      setStatus({ kind: "ok", text: "Saved. The draft passes every check." });
    } else {
      setStatus({ kind: "ok", text: kind === "approve" ? "Approved: it is now live in Drills." : "Rejected." });
      await onDone();
    }
  }

  const answer = s.find_line;
  return (
    <article aria-labelledby="draft-title" className="min-w-0 space-y-5">
      <header className="space-y-1">
        <h2 id="draft-title" className="text-xl font-semibold">{authored.title}</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <code>{authored.slug}</code> · difficulty {authored.difficulty} · {authored.atlas_ids.join(", ")} · {authored.tool_slugs.join(", ")}
        </p>
        {draft.check && (
          <div className="rounded-md bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/40">
            {draft.check.outcome === "published" ? (
              <p>This drill was published automatically and later unpublished.</p>
            ) : (
              <>
                <p className="font-medium">Why it wasn&apos;t published automatically:</p>
                <ul className="list-disc pl-5">
                  {draft.check.reasons.map((reason, i) => (
                    <li key={i} className="break-words">{reason}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {draft.row.news_topic && <BasedOn topic={draft.row.news_topic} />}
        {draft.source && (
          <p className="text-sm">
            From: {draft.source.summary}{" "}
            {/^https:\/\//i.test(draft.source.url) ? (
              <a href={draft.source.url} target="_blank" rel="noopener noreferrer" className="link">
                Read the advisory ({draft.source.source_id})
              </a>
            ) : (
              <span>({draft.source.source_id}; its link isn&apos;t https, so it isn&apos;t shown)</span>
            )}
          </p>
        )}
      </header>

      {editing ? (
        <div className="space-y-2">
          <label htmlFor="draft-json" className="block text-sm font-medium">
            Drill JSON (same format as <code>data/drills/*.json</code>)
          </label>
          <textarea
            id="draft-json"
            value={json}
            onChange={(e) => setJson(e.target.value)}
            spellCheck={false}
            rows={24}
            className="w-full rounded-md border border-zinc-300 bg-white p-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const parsed = parseJson();
                if (!parsed) return;
                const problems = validateDrill({ ...parsed, status: "approved", is_hero: false });
                setStatus(problems.length ? { kind: "error", lines: problems } : { kind: "ok", text: "Passes every check." });
              }}
              className="btn-quiet px-3 py-1.5 text-sm"
            >
              Check
            </button>
            <button type="button" onClick={() => act("save")} disabled={status.kind === "busy"} className="btn px-3 py-1.5 text-sm">
              Save changes
            </button>
            <button
              type="button"
              onClick={() => {
                setJson(JSON.stringify(authored, null, 2));
                setEditing(false);
                setStatus({ kind: "idle" });
              }}
              className="link rounded-md px-3 py-1.5 text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <ScenePanel scenario={s} />
          <p className="leading-7">{s.context}</p>
          <FileViewer files={s.files as DrillFile[]} active={Math.min(activeFile, s.files.length - 1)} onActiveChange={setActiveFile} selected={null} answer={answer} />
          {answer && (
            <p className="text-sm">
              Answer: line {answer.line} of <code>{answer.file}</code> (outlined).
            </p>
          )}
          {s.approve_block && (
            <div className="rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
              <p className="text-sm font-medium">The agent asks:</p>
              <p className="mt-1 leading-7">{s.approve_block.request}</p>
              <p className="mt-2 text-sm">
                Correct answer: <strong>{s.approve_block.correct}</strong>
              </p>
            </div>
          )}
          <div>
            <h3 className="font-semibold">Replay</h3>
            <ol className="mt-1 list-decimal space-y-1 pl-6">
              {s.replay.map((step: { actor: string; action: string }, i: number) => (
                <li key={i}>
                  <span className="font-medium capitalize">{step.actor}:</span> {step.action}
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h3 className="font-semibold">Lesson</h3>
            <p className="leading-7">{s.lesson}</p>
          </div>
          <button type="button" onClick={() => setEditing(true)} className="link text-sm">
            Edit JSON
          </button>
        </div>
      )}

      <div className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <label htmlFor="review-note" className="block text-sm font-medium">
          Note (required to reject; editors only)
        </label>
        <textarea
          id="review-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          className="w-full rounded-md border border-zinc-300 bg-white p-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => act("approve")} disabled={status.kind === "busy"} className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            Approve and publish
          </button>
          <button type="button" onClick={() => act("reject")} disabled={status.kind === "busy"} className="rounded-md border border-rose-700 px-4 py-2 text-sm font-medium text-rose-700 disabled:opacity-50 dark:border-rose-400 dark:text-rose-400">
            Reject
          </button>
        </div>
      </div>

      <div aria-live="polite">
        {status.kind === "busy" && <p className="text-sm text-zinc-500 dark:text-zinc-400">Saving…</p>}
        {status.kind === "ok" && <p className="text-sm text-emerald-700 dark:text-emerald-400">{status.text}</p>}
        {status.kind === "error" && (
          <div role="alert" className="rounded-md border border-rose-300 p-3 text-sm text-rose-800 dark:border-rose-800 dark:text-rose-300">
            <p className="font-medium">Not saved:</p>
            <ul className="list-disc pl-5">
              {status.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}

type SpreadRow = { status: string; format: string; drill_solutions: { solution: Solution } | { solution: Solution }[] | null };
type Spread = { byAttack: Record<string, { approved: number; draft: number }>; approve: number; block: number };

/** Approved and draft drills per attack type, and approve-or-block answers, so gaps are easy to see. */
function spreadOf(rows: SpreadRow[]): Spread {
  const byAttack: Spread["byAttack"] = Object.fromEntries([...ATTACK_IDS, "none"].map((id) => [id, { approved: 0, draft: 0 }]));
  let approve = 0;
  let block = 0;
  for (const r of rows) {
    const sol = Array.isArray(r.drill_solutions) ? r.drill_solutions[0]?.solution : r.drill_solutions?.solution;
    const key = sol?.attack && sol.attack in byAttack ? sol.attack : "none";
    if (r.status === "approved") byAttack[key].approved++;
    else byAttack[key].draft++;
    if (r.format === "approve_block") {
      if (sol?.approve_block?.correct === "approve") approve++;
      else block++;
    }
  }
  return { byAttack, approve, block };
}

function ContentSpread({ spread }: { spread: Spread }) {
  const total = spread.approve + spread.block;
  const low = total > 0 && spread.approve * 3 < total;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Content spread</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">Aim: 10–15 approved drills over at least 5 attack types, and at least a third of approve-or-block drills answered &quot;approve&quot;.</p>
      <table className="w-full max-w-xl text-sm">
        <thead>
          <tr className="text-left text-zinc-500 dark:text-zinc-400">
            <th className="py-1 font-medium">Attack type</th>
            <th className="py-1 font-medium">Approved</th>
            <th className="py-1 font-medium">Drafts</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(spread.byAttack)
            .filter(([id, c]) => id !== "none" || c.approved + c.draft > 0)
            .map(([id, c]) => (
              <tr key={id} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="py-1">{id === "none" ? "Not set (older drills)" : ATTACKS[id as keyof typeof ATTACKS].name}</td>
                <td className={`py-1 ${c.approved === 0 ? "text-amber-700 dark:text-amber-400" : ""}`}>{c.approved}</td>
                <td className="py-1">{c.draft}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p className={`text-sm ${low ? "text-amber-700 dark:text-amber-400" : ""}`}>
        Approve-or-block answers: {spread.approve} approve, {spread.block} block
        {low ? ". Fewer than a third are \"approve\": the next drafts will ask for approve." : "."}
      </p>
    </section>
  );
}

/** What the player sees on the simulated desktop before answering, plus the hint and attack type. */
function ScenePanel({ scenario }: { scenario: { scene?: Scene | null; hint?: string; attack?: string } }) {
  const scene = scenario.scene;
  const attack = scenario.attack ? ATTACKS[scenario.attack as keyof typeof ATTACKS] : undefined;
  if (!scene) {
    return <p className="rounded-md bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/40">No scene: this drill plays with the default scene built from its context.</p>;
  }
  return (
    <div className="space-y-2 rounded-lg border border-zinc-300 p-4 text-sm leading-6 dark:border-zinc-700">
      <p>
        <span className="font-medium">Scene:</span> {scene.template.replace("_", " ")}
        {attack && (
          <>
            {" · "}
            <span className="font-medium">Teaches:</span> {attack.name}
          </>
        )}
      </p>
      <p><span className="font-medium">Setup:</span> {scene.setup}</p>
      <p><span className="font-medium">{scene.notification.from}:</span> {scene.notification.text}</p>
      <p>
        <span className="font-medium">Choice:</span> {scene.checkpoint.question} [{scene.checkpoint.act_label}] or [{scene.checkpoint.check_label}]
      </p>
      <p><span className="font-medium">If they act first:</span> {scene.checkpoint.rush_outcome}</p>
      {scenario.hint && <p><span className="font-medium">Hint after a wrong line:</span> {scenario.hint}</p>}
    </div>
  );
}

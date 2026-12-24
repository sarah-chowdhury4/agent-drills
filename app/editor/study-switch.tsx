"use client";

import { useCallback, useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { formatWhen, type StudyStatus } from "@/lib/study";
import { readStudyStatus } from "@/lib/study-status";
import { useSession } from "@/lib/use-session";

type Loaded = { status: StudyStatus; joined: number; finished: number };

/** Editors open and close the study here. The database checks the role again. */
export function StudySwitch() {
  const session = useSession();
  const isEditor = session.status === "signed-in" && session.role === "editor";
  const [loaded, setLoaded] = useState<Loaded | "error" | null>(null);
  const [closesAt, setClosesAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [status, sessions] = await Promise.all([readStudyStatus(), backend().from("study_sessions").select("finished_at")]);
    if (!status || sessions.error) return setLoaded("error");
    const rows = sessions.data as { finished_at: string | null }[];
    setLoaded({ status, joined: rows.length, finished: rows.filter((r) => r.finished_at).length });
  }, []);

  useEffect(() => {
    if (!isEditor) return;
    (async () => {
      await refresh();
    })();
  }, [isEditor, refresh]);

  if (!isEditor || !loaded) return null;

  async function set(open: boolean) {
    setBusy(true);
    setError(null);
    const at = open && closesAt ? new Date(closesAt) : null;
    try {
      const { error, status } = await backend().rpc("set_study_open", { p_open: open, p_closes_at: at?.toISOString() ?? null });
      if (error) setError(error.code === "22023" ? "Pick a closing time in the future." : `That didn't save. Try again. (Error ${error.code || status})`);
      else await refresh();
    } catch {
      setError("We couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="study-switch" className="mb-8 space-y-3 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
      <h2 id="study-switch" className="font-semibold">
        Study: {loaded === "error" ? "unknown" : loaded.status.open ? "open" : "closed"}
      </h2>
      {loaded === "error" ? (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">We couldn&apos;t read the study&apos;s state. Reload the page.</p>
      ) : (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {loaded.joined} joined, {loaded.finished} finished.{" "}
            {loaded.status.open
              ? loaded.status.closes_at
                ? `Closes by itself ${formatWhen(loaded.status.closes_at)}.`
                : "Stays open until you close it."
              : loaded.status.accepts_answers && loaded.status.finish_by
                ? `People who had started can finish until ${formatWhen(loaded.status.finish_by)}.`
                : "Nobody can join, and the home page doesn't show it."}
          </p>
          {loaded.status.open ? (
            <button type="button" disabled={busy} onClick={() => set(false)} className="btn">
              Close the study now
            </button>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <label className="space-y-1 text-sm">
                <span className="block">Close by itself at (optional, your time)</span>
                <input
                  type="datetime-local"
                  value={closesAt}
                  onChange={(e) => setClosesAt(e.target.value)}
                  className="rounded-md border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
                />
              </label>
              <button type="button" disabled={busy} onClick={() => set(true)} className="btn">
                Open the study
              </button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
    </section>
  );
}

"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { backend } from "@/lib/backend";

export type AutoDrill = { id: number; slug: string; title: string; published_at: string | null };

/** Drills the weekly job published by itself, newest first, each with a way to take it down at once. */
export function AutoPublished({ drills, onChange }: { drills: AutoDrill[]; onChange: () => Promise<void> }) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  async function unpublish(drill: AutoDrill) {
    setBusyId(drill.id);
    setMessage(null);
    try {
      const res = await backend().from("drills").update({ status: "draft", published_at: null }).eq("id", drill.id).eq("status", "approved").select("id");
      if (res.error) throw res.error;
      await onChange();
      // No row changed: it was already taken down (another tab), or this account is no longer an editor.
      if (!res.data.length) setMessage({ ok: false, text: `"${drill.title}" was not changed. It may already be unpublished.` });
      else setMessage({ ok: true, text: `Unpublished "${drill.title}". Players can't see it any more; their answers are kept. It is back in the drafts above.` });
      heading.current?.focus(); // the button that had focus is gone
    } catch {
      setMessage({ ok: false, text: `We couldn't unpublish "${drill.title}". It is still live. Check your connection and try again.` });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-labelledby="auto-published" className="space-y-3">
      <h2 id="auto-published" ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
        Published automatically
      </h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        The weekly job publishes a drill once it passes every check and a second AI review. If one is wrong, unpublish it.
      </p>
      <div aria-live="polite">
        {message && <p className={`text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>{message.text}</p>}
      </div>
      {drills.length === 0 ? (
        <p className="text-sm">None are live right now.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {drills.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <Link href={`/drills/${d.slug}`} className="link">
                  {d.title}
                </Link>
                {d.published_at && <span className="block text-xs text-zinc-500 dark:text-zinc-400">Live since {d.published_at.slice(0, 10)}</span>}
              </span>
              <button
                type="button"
                onClick={() => unpublish(d)}
                disabled={busyId !== null}
                aria-label={`Unpublish ${d.title}`}
                className="rounded-md border border-rose-700 px-3 py-1.5 text-sm font-medium text-rose-700 disabled:opacity-50 dark:border-rose-400 dark:text-rose-400"
              >
                {busyId === d.id ? "Unpublishing…" : "Unpublish"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

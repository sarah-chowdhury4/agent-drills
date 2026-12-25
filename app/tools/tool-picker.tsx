"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { diffPicks, KIND_LABELS, type Tool } from "@/lib/tools";
import { useSession } from "@/lib/use-session";
import { LoadingRings } from "../loading-rings";
import { Split } from "../split";

type Load = { status: "loading" } | { status: "error" } | { status: "ready"; tools: Tool[]; saved: Set<number> };

/** Which tools do you use? Drills tagged with them are listed first. */
export function ToolPicker() {
  const session = useSession();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (session.status !== "signed-in") return;
    let cancelled = false;
    (async () => {
      try {
        const db = backend();
        const [tools, mine] = await Promise.all([db.from("tools").select("id, kind, name, slug").order("name"), db.from("user_tools").select("tool_id")]);
        if (tools.error || mine.error) throw new Error("load");
        const saved = new Set((mine.data ?? []).map((r) => r.tool_id as number));
        if (!cancelled) {
          setLoad({ status: "ready", tools: tools.data as Tool[], saved });
          setPicked(new Set(saved));
        }
      } catch {
        if (!cancelled) setLoad({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session.status]);

  if (session.status === "loading" || (session.status === "signed-in" && load.status === "loading")) {
    return <LoadingRings label="Loading your tools" />;
  }
  if (session.status === "signed-out") {
    return (
      <Split>
        <h1 className="title-sm">Your tools</h1>
        <p className="max-w-[46ch] text-lg text-muted">Sign in to pick the tools you use, so drills about them come first.</p>
        <Link href="/sign-in?next=/tools" className="btn">
          Sign in
        </Link>
      </Split>
    );
  }
  if (session.status === "error" || load.status === "error") {
    return (
      <p role="alert" className="wrap clear pb-16 text-rose-700 dark:text-rose-400">
        We couldn&apos;t load the tools. Check your connection and reload the page.
      </p>
    );
  }
  if (load.status !== "ready") return null;

  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const { add, remove } = diffPicks(load.saved, picked);
  const changed = add.length + remove.length > 0;

  async function save() {
    if (load.status !== "ready") return;
    setSaving(true);
    setMessage(null);
    try {
      const db = backend();
      if (remove.length) {
        const r = await db.from("user_tools").delete().in("tool_id", remove);
        if (r.error) throw r.error;
      }
      if (add.length) {
        const r = await db.from("user_tools").upsert(add.map((tool_id) => ({ tool_id })), { onConflict: "user_id,tool_id", ignoreDuplicates: true }) // another tab may have saved it already;
        if (r.error) throw r.error;
      }
      setLoad({ ...load, saved: new Set(picked) });
      setMessage({ ok: true, text: "Saved. Drills for your tools now come first." });
    } catch {
      setMessage({ ok: false, text: "We couldn't save your tools. Check your connection and try again." });
    } finally {
      setSaving(false);
    }
  }

  const kinds = Object.keys(KIND_LABELS) as Tool["kind"][];
  return (
    <form
      className="sheet"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <header className="sheet-side">
        <h1 className="title-sm">Which tools do you use?</h1>
        <p className="text-lg text-muted">
          Drills about these come first in the list. You can still play every drill, and change this any time.
        </p>
      </header>
      <div className="space-y-10">
        {kinds.map((kind) => {
          const tools = load.tools.filter((t) => t.kind === kind);
          if (!tools.length) return null;
          return (
            <fieldset key={kind} className="space-y-2">
              <legend className="heading mb-4">{KIND_LABELS[kind]}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {tools.map((t) => (
                  <label key={t.id} className="panel flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-wash">
                    <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
                    {t.name}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={!changed || saving} className="btn">
            {saving ? "Saving…" : "Save my tools"}
          </button>
          <Link href="/drills" className="link text-sm">
            Go to drills
          </Link>
          {message && (
            <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-emerald-700 dark:text-emerald-400" : "text-sm text-rose-700 dark:text-rose-400"}>
              {message.text}
            </p>
          )}
        </div>
      </div>
    </form>
  );
}

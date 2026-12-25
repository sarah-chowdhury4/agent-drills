"use client";

import { useEffect, useRef, useState } from "react";
import { backend } from "@/lib/backend";
import { logDrillEvents } from "@/lib/drill-events";
import { explainersFor, technicalLinks, type DrillReading, type ReadingLink } from "@/lib/read-more";

/**
 * Read more: explainers for the attack type, then "Technical details" from trusted data. Nothing at
 * all when a drill has neither (most safe cases). behindButton: a button that opens the list.
 */
export function ReadMore({ drillId, attack, signedIn, behindButton = false }: { drillId: number; attack?: string; signedIn: boolean; behindButton?: boolean }) {
  const [technical, setTechnical] = useState<ReadingLink[]>([]);
  const [open, setOpen] = useState(!behindButton);
  const list = useRef<HTMLElement>(null);

  // The button is replaced by the list, so focus moves to it.
  useEffect(() => {
    if (behindButton && open) list.current?.focus();
  }, [behindButton, open]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await backend().rpc("drill_reading", { p_drill_id: drillId });
        if (!cancelled && !error) setTechnical(technicalLinks(data as DrillReading));
      } catch {
        // Read more is extra: the explainers still show without it.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [drillId]);

  const explainers = explainersFor(attack);
  if (!explainers.length && !technical.length) return null;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-quiet w-full px-4 py-2.5">
        Read more
      </button>
    );
  }
  const opened = (url: string) => signedIn && logDrillEvents(drillId, [{ kind: "read_more_opened", detail: { url: url.slice(0, 200) } }]);
  const item = (l: ReadingLink) => (
    <li key={l.url}>
      <a href={l.url} target="_blank" rel="noopener noreferrer" onClick={() => opened(l.url)} className="link">
        {l.title}
      </a>{" "}
      <span className="text-zinc-500 dark:text-zinc-400">({l.publisher})</span>
    </li>
  );

  return (
    <section ref={list} tabIndex={-1} aria-labelledby={`read-more-${drillId}`} className="space-y-2 text-left text-sm leading-6 outline-none">
      <h3 id={`read-more-${drillId}`} className="font-semibold">Read more</h3>
      {explainers.length > 0 && <ul className="list-disc space-y-1 pl-5">{explainers.map(item)}</ul>}
      {technical.length > 0 && (
        <details open={behindButton || !explainers.length}>
          <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">Technical details</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">{technical.map(item)}</ul>
        </details>
      )}
    </section>
  );
}

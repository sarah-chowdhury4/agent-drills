"use client";

import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { logDrillEvents } from "@/lib/drill-events";
import { explainersFor, technicalLinks, type DrillReading, type ReadingLink } from "@/lib/read-more";

/** Read more: explainers for the attack type, then "Technical details" from trusted data. */
export function ReadMore({ drillId, attack, signedIn }: { drillId: number; attack?: string; signedIn: boolean }) {
  const [technical, setTechnical] = useState<ReadingLink[]>([]);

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
  const opened = (url: string) => signedIn && logDrillEvents(drillId, [{ kind: "read_more_opened", detail: { url: url.slice(0, 200) } }]);
  const item = (l: ReadingLink) => (
    <li key={l.url}>
      <a href={l.url} target="_blank" rel="noopener noreferrer" onClick={() => opened(l.url)} className="underline underline-offset-2">
        {l.title}
      </a>{" "}
      <span className="text-zinc-500">({l.publisher})</span>
    </li>
  );

  return (
    <section aria-labelledby={`read-more-${drillId}`} className="space-y-2 text-left text-sm leading-6">
      <h3 id={`read-more-${drillId}`} className="font-semibold">Read more</h3>
      {explainers.length > 0 && <ul className="list-disc space-y-1 pl-5">{explainers.map(item)}</ul>}
      {technical.length > 0 && (
        <details>
          <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">Technical details</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">{technical.map(item)}</ul>
        </details>
      )}
    </section>
  );
}

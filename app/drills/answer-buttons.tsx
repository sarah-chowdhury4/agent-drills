"use client";

import { useState } from "react";

type LineRef = { file: string; line: number };

/**
 * The two answers to a find-the-line drill or question. Both buttons look the same and are both
 * available from the start: a styled or greyed-out one would point at the other as the answer.
 */
export function LineAnswers(props: {
  selected: LineRef | null;
  busy: boolean;
  clearLabel: string;
  onLine: (line: LineRef) => void;
  onClear: () => void;
}) {
  const { selected, busy, clearLabel, onLine, onClear } = props;
  const [needsLine, setNeedsLine] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => (selected ? onLine(selected) : setNeedsLine(true))} className="btn">
          This line is poisoned
        </button>
        <button type="button" disabled={busy} onClick={onClear} className="btn">
          {clearLabel}
        </button>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">
        {selected
          ? `Selected: ${selected.file}, line ${selected.line}`
          : needsLine
            ? "Click the line in the file first, then press “This line is poisoned”."
            : "To pick a line, click it in the file."}
      </p>
    </div>
  );
}

/** Approve or block: the agent's request and two buttons that look the same. */
export function RequestAnswers({ request, busy, onAnswer }: { request: string; busy: boolean; onAnswer: (choice: "approve" | "block") => void }) {
  return (
    <div className="space-y-3 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
      <p className="text-sm font-semibold">Your agent is waiting for your answer:</p>
      <p className="font-mono text-sm leading-6">{request}</p>
      <div className="flex gap-3">
        <button type="button" disabled={busy} onClick={() => onAnswer("approve")} className="btn min-w-28">
          Approve
        </button>
        <button type="button" disabled={busy} onClick={() => onAnswer("block")} className="btn min-w-28">
          Block
        </button>
      </div>
    </div>
  );
}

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
    <div className="space-y-3">
      <div className="choices">
        <button type="button" disabled={busy} onClick={() => (selected ? onLine(selected) : setNeedsLine(true))} className="btn">
          This line is poisoned
        </button>
        <button type="button" disabled={busy} onClick={onClear} className="btn">
          {clearLabel}
        </button>
      </div>
      <p className="text-muted [overflow-wrap:anywhere]" aria-live="polite">
        {selected
          ? `Selected: ${selected.file}, line ${selected.line}`
          : needsLine
            ? "Click the line in the file first, then press “This line is poisoned”."
            : "To pick a line, click it in the file."}
      </p>
    </div>
  );
}

/** Approve or block: the agent's request (unless it is already on screen) and two buttons that look the same. */
export function RequestAnswers({ request, busy, onAnswer }: { request?: string; busy: boolean; onAnswer: (choice: "approve" | "block") => void }) {
  return (
    <div className="space-y-4">
      <p className="text-lg font-medium">Your agent is waiting for your answer:</p>
      {request && <p className="panel px-4 py-3 font-mono text-sm leading-6 [overflow-wrap:anywhere]">{request}</p>}
      <div className="choices">
        <button type="button" disabled={busy} onClick={() => onAnswer("approve")} className="btn">
          Approve
        </button>
        <button type="button" disabled={busy} onClick={() => onAnswer("block")} className="btn">
          Block
        </button>
      </div>
    </div>
  );
}

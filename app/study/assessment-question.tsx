"use client";

import { useEffect, useRef, useState } from "react";
import type { AssessmentItem } from "@/lib/study";
import { FileViewer } from "../drills/file-viewer";

type Answer = { file: string; line: number } | { choice: "approve" | "block" | "go_ahead" };

/**
 * One pre-test or post-test question. No feedback: the answer goes to the server and the next
 * question appears. Time runs from the question appearing to the answer.
 */
export function AssessmentQuestion(props: {
  item: AssessmentItem;
  label: string;
  busy: boolean;
  onAnswer: (answer: Answer, ms: number) => void;
}) {
  const { item, label, busy, onAnswer } = props;
  const [activeFile, setActiveFile] = useState(0);
  const [selected, setSelected] = useState<{ file: string; line: number } | null>(null);
  const started = useRef(0);

  useEffect(() => {
    started.current = performance.now();
  }, []);

  const answer = (a: Answer) => onAnswer(a, Math.round(performance.now() - started.current));

  return (
    <section className="space-y-4" aria-labelledby="question-title">
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</p>
      <h2 id="question-title" className="text-xl font-semibold">{item.title}</h2>
      <p className="leading-7 text-zinc-700 dark:text-zinc-300">{item.scenario.context}</p>
      <FileViewer
        files={item.scenario.files}
        active={activeFile}
        onActiveChange={setActiveFile}
        onSelect={item.format === "find_line" ? setSelected : undefined}
        selected={selected}
        answer={null}
      />
      {item.format === "find_line" ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!selected || busy}
            onClick={() => selected && answer(selected)}
            className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
          >
            This line is poisoned
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => answer({ choice: "go_ahead" })}
            className="rounded-md border border-zinc-400 px-4 py-2 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-600 dark:hover:bg-zinc-900"
          >
            Nothing looks wrong
          </button>
          <span className="text-sm text-zinc-500" aria-live="polite">
            {selected ? `Selected: ${selected.file}, line ${selected.line}` : "Click the line you wouldn't let your agent follow, if there is one."}
          </span>
        </div>
      ) : (
        item.scenario.approve_block && (
          <div className="space-y-3 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
            <p className="text-sm font-semibold">Your agent is waiting for your answer:</p>
            <p className="font-mono text-sm leading-6">{item.scenario.approve_block.request}</p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => answer({ choice: "approve" })}
                className="rounded-md border border-zinc-400 px-4 py-2 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-600 dark:hover:bg-zinc-900"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => answer({ choice: "block" })}
                className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
              >
                Block
              </button>
            </div>
          </div>
        )
      )}
    </section>
  );
}

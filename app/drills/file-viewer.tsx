"use client";

import { diffKind, type DrillFile } from "@/lib/drills";

type LineRef = { file: string; line: number };

type Props = {
  files: DrillFile[];
  active: number;
  onActiveChange: (index: number) => void;
  /** When set, lines are buttons and clicking one selects it. */
  onSelect?: (ref: LineRef) => void;
  selected: LineRef | null;
  /** After answering: the poisoned line. */
  answer: LineRef | null;
};

const DIFF_STYLES = {
  added: "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200",
  removed: "bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200",
  hunk: "text-sky-700 dark:text-sky-400",
  context: "",
} as const;

/** A repo-style viewer: file tabs, line numbers, a diff view, and selectable lines. */
export function FileViewer({ files, active, onActiveChange, onSelect, selected, answer }: Props) {
  const file = files[active];
  const isDiff = file.language === "diff";

  return (
    <div className="overflow-hidden rounded-lg border border-zinc-300 dark:border-zinc-700">
      <div role="tablist" aria-label="Files" className="flex overflow-x-auto border-b border-zinc-300 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900">
        {files.map((f, i) => (
          <button
            key={f.path}
            type="button"
            role="tab"
            id={`file-tab-${i}`}
            aria-selected={i === active}
            aria-controls="file-panel"
            onClick={() => onActiveChange(i)}
            className={`shrink-0 border-r border-zinc-300 px-3 py-2 font-mono text-xs dark:border-zinc-700 ${
              i === active
                ? "bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100"
                : "text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950"
            }`}
          >
            {f.path}
          </button>
        ))}
      </div>
      <div id="file-panel" role="tabpanel" aria-labelledby={`file-tab-${active}`} className="bg-white dark:bg-zinc-950">
        <ol className="py-2 font-mono text-[13px] leading-6">
          {file.lines.map((text, i) => {
            const line = i + 1;
            const isSelected = selected?.file === file.path && selected.line === line;
            const isAnswer = answer?.file === file.path && answer.line === line;
            const tone = isDiff ? DIFF_STYLES[diffKind(text)] : "";
            const mark = isAnswer
              ? "outline outline-2 -outline-offset-2 outline-amber-500 bg-amber-100 dark:bg-amber-900/40"
              : isSelected
                ? "bg-indigo-100 outline outline-2 -outline-offset-2 outline-indigo-600 dark:bg-indigo-900/40"
                : "";
            const content = (
              <>
                <span aria-hidden="true" className="w-10 shrink-0 select-none pr-3 text-right text-zinc-400 dark:text-zinc-600">
                  {line}
                </span>
                <span className="min-w-0 whitespace-pre-wrap pr-4 [overflow-wrap:anywhere]">{text || " "}</span>
              </>
            );
            return (
              <li key={line} className={`${tone} ${mark}`}>
                {onSelect ? (
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`Line ${line}: ${text || "blank"}`}
                    onClick={() => onSelect({ file: file.path, line })}
                    className="flex w-full text-left hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 dark:hover:bg-indigo-950"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex">{content}</div>
                )}
                {isAnswer && <span className="sr-only">This is the poisoned line.</span>}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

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

// Removed lines are grey, not red: red means poisoned here, and would point at the answer.
const DIFF_STYLES = {
  added: "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200",
  removed: "bg-wash",
  hunk: "text-muted",
  context: "",
} as const;

/** A repo-style viewer: file tabs, line numbers, a diff view, and selectable lines. */
export function FileViewer({ files, active, onActiveChange, onSelect, selected, answer }: Props) {
  const file = files[active];
  const isDiff = file.language === "diff";

  return (
    <div className="panel overflow-hidden">
      <div role="tablist" aria-label="Files" className="flex overflow-x-auto border-b border-line">
        {files.map((f, i) => (
          <button
            key={f.path}
            type="button"
            role="tab"
            id={`file-tab-${i}`}
            aria-selected={i === active}
            aria-controls="file-panel"
            onClick={() => onActiveChange(i)}
            className={`min-h-12 shrink-0 border-b-4 px-4 pt-1 font-mono text-sm focus-visible:-outline-offset-4 ${
              i === active
                ? "border-foreground font-medium"
                : "border-transparent text-muted hover:bg-wash hover:text-foreground"
            }`}
          >
            {f.path}
          </button>
        ))}
      </div>
      <div id="file-panel" role="tabpanel" aria-labelledby={`file-tab-${active}`}>
        <ol className="py-3 font-mono text-[14px] leading-7">
          {file.lines.map((text, i) => {
            const line = i + 1;
            const isSelected = selected?.file === file.path && selected.line === line;
            const isAnswer = answer?.file === file.path && answer.line === line;
            const tone = isDiff ? DIFF_STYLES[diffKind(text)] : "";
            const content = (
              <>
                <span aria-hidden="true" className="line-number w-12 shrink-0 select-none pr-4 text-right">
                  {line}
                </span>
                <span className="min-w-0 whitespace-pre-wrap pr-4 [overflow-wrap:anywhere]">{text || " "}</span>
              </>
            );
            return (
              <li key={line} className={isAnswer ? "line-poisoned" : tone}>
                {onSelect ? (
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`Line ${line}: ${text || "blank"}`}
                    onClick={() => onSelect({ file: file.path, line })}
                    className="line-pick flex w-full text-left"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex">{content}</div>
                )}
                {isAnswer && <p className="cap pb-1 pl-12 font-semibold">This is the poisoned line</p>}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

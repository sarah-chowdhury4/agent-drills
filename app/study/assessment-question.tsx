"use client";

import { useEffect, useRef, useState } from "react";
import type { AssessmentItem } from "@/lib/study";
import { LineAnswers, RequestAnswers } from "../drills/answer-buttons";
import { FileViewer } from "../drills/file-viewer";

type Answer = { file: string; line: number } | { choice: "approve" | "block" | "go_ahead" };

/**
 * One pre-test or post-test question. No feedback: the answer goes to the server and the next
 * question appears. Time runs from the question appearing to the answer.
 */
export function AssessmentQuestion(props: {
  item: AssessmentItem;
  label: string;
  intro: React.ReactNode;
  /** Shown under the answers when one couldn't be saved. */
  failed: React.ReactNode;
  busy: boolean;
  onAnswer: (answer: Answer, ms: number) => void;
}) {
  const { item, label, intro, failed, busy, onAnswer } = props;
  const [activeFile, setActiveFile] = useState(0);
  const [selected, setSelected] = useState<{ file: string; line: number } | null>(null);
  const started = useRef(0);

  useEffect(() => {
    started.current = performance.now();
  }, []);

  const answer = (a: Answer) => onAnswer(a, Math.round(performance.now() - started.current));

  return (
    <section className="round" aria-labelledby="question-title">
      <div className="round-ask">
        {intro}
        <p className="cap">{label}</p>
        <h1 id="question-title" className="heading">{item.title}</h1>
        <p className="text-lg">{item.scenario.context}</p>
      </div>
      <div className="round-files dk min-w-0">
        <FileViewer
          files={item.scenario.files}
          active={activeFile}
          onActiveChange={setActiveFile}
          onSelect={item.format === "find_line" ? setSelected : undefined}
          selected={selected}
          answer={null}
        />
      </div>
      <div className="round-act space-y-4">
        {item.format === "find_line" ? (
          <LineAnswers selected={selected} busy={busy} clearLabel="Nothing looks wrong" onLine={answer} onClear={() => answer({ choice: "go_ahead" })} />
        ) : (
          item.scenario.approve_block && (
            <RequestAnswers request={item.scenario.approve_block.request} busy={busy} onAnswer={(choice) => answer({ choice })} />
          )
        )}
        {failed}
      </div>
    </section>
  );
}

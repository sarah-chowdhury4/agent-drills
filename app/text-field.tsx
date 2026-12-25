"use client";

import { useEffect, useRef } from "react";
import { drawField } from "@/lib/byte-art";
import { DAILY_LINES } from "./byte-stream";

/**
 * Faint text behind a dark area (.field-box), with the agent or a few characters lit up in it as bits.
 * Decoration: say in words whatever the characters say. alone: nothing else is in the area.
 */
export function TextField({ words = DAILY_LINES, text, alone = false }: { words?: string[]; text?: string; alone?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const source = words.join("\n"); // the same words in a new array don't start it again
  useEffect(() => drawField(canvas.current!, source.split("\n"), text === undefined ? "agent" : { text }, alone), [source, text, alone]);
  return (
    <div className="field-art" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}

"use client";

import { useLayoutEffect, useRef } from "react";
import { drawRings } from "@/lib/byte-art";

// One loading screen often follows another (the page's code, then its data). They count as one:
// the rings carry on, and the page opens once, when the last one goes.
let showing = 0;
let since = 0;
let opening: ReturnType<typeof setTimeout> | undefined;

// As in globals.css: until then the screen is still the page's own colour.
const VISIBLE_AFTER_MS = 200;
const OPENING_MS = 950;

function openPage() {
  const html = document.documentElement;
  html.dataset.opening = "";
  opening = setTimeout(() => delete html.dataset.opening, OPENING_MS);
}

/** Covers the page while its data loads. The page under it opens in a growing circle when it goes. */
export function LoadingRings({ label }: { label: string }) {
  const screen = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    clearTimeout(opening);
    delete document.documentElement.dataset.opening;
    if (since) screen.current!.dataset.now = "";
    else since = performance.now();
    showing++;
    const stop = drawRings(canvas.current!);
    return () => {
      stop();
      showing--;
      // After React has put the next thing in place, but before the browser paints it.
      queueMicrotask(() => {
        if (showing || !since) return;
        const shown = performance.now() - since;
        since = 0;
        if (shown > VISIBLE_AFTER_MS) openPage();
      });
    };
  }, []);

  return (
    <div ref={screen} className="loading">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <div className="absolute inset-x-0 top-0 grid h-[min(100%,calc(100svh-var(--header)))] place-items-center p-4">
        <p role="status" className="rounded bg-[#e6edf1] px-4 py-2 font-mono text-[15px] font-medium text-[#101f2b]">
          {label}…
        </p>
      </div>
    </div>
  );
}

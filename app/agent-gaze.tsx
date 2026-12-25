"use client";

import { useEffect } from "react";

const REACH = 180; // px from its face at which the agent looks as far as it can

/** Makes every agent on the page look at the pointer: sets --look-x and --look-y, from -1 to 1, on each face. */
export function AgentGaze() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let pointer: { x: number; y: number } | null = null;
    let frame = 0;
    const looks = new WeakMap<Element, { x: number; y: number }>();

    const turn = () => {
      let moving = false;
      for (const face of document.querySelectorAll<SVGElement>(".agent-face")) {
        const look = looks.get(face) ?? { x: 0, y: 0 };
        const b = face.getBoundingClientRect();
        const dx = pointer ? pointer.x - b.left - b.width / 2 : 0;
        const dy = pointer ? pointer.y - b.top - b.height * 0.65 : 0;
        const far = Math.max(REACH, Math.hypot(dx, dy));
        const x = look.x + (dx / far - look.x) * 0.25;
        const y = look.y + (dy / far - look.y) * 0.25;
        if (Math.hypot(x - look.x, y - look.y) > 0.002) moving = true;
        looks.set(face, { x, y });
        face.style.setProperty("--look-x", x.toFixed(3));
        face.style.setProperty("--look-y", y.toFixed(3));
      }
      frame = moving ? requestAnimationFrame(turn) : 0;
    };
    const start = () => {
      if (!frame) frame = requestAnimationFrame(turn);
    };
    const onMove = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY };
      start();
    };
    const onLeave = () => {
      pointer = null;
      start();
    };
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerdown", onMove, { passive: true });
    addEventListener("scroll", start, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onMove);
      removeEventListener("scroll", start);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);
  return null;
}

// The two canvas drawings: the rings of the loading screen, and text turning into bits on its way
// into the agent. Each starts drawing and returns a function that stops it.

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Sizes the canvas to its box for this screen's pixels, clears it, and returns its context and size. */
function fit(canvas: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const scale = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  return [ctx, w, h];
}

/** The page's code font under the name next/font gave it. */
const monoFont = () => getComputedStyle(document.documentElement).getPropertyValue("--font-geist-mono").trim() || "monospace";

/** "agent" in binary: 40 bits, once around each ring. */
export const WORD = [..."agent"].flatMap((c) => [...c.charCodeAt(0).toString(2).padStart(8, "0")].map(Number));

const RINGS = [0, 1, 2, 3, 4, 5];
const RED_RING = 2;

/** Rings of bits that fly outwards from the centre. Time runs from the page's start, so a second loading screen carries on from the first. */
export function drawRings(canvas: HTMLCanvasElement): () => void {
  const mono = monoFont();
  let frame = 0;
  let stopped = false;
  const draw = (t: number) => {
    if (stopped) return;
    const box = fit(canvas);
    if (!box) return;
    const [ctx, w, h] = box;
    const rings = RINGS.map((i) => ({ i, k: still() ? (i + 0.7) / 6 : (t / 2400 + i / 6) % 1 })).sort((a, b) => a.k - b.k);
    for (const { i, k } of rings) {
      const radius = 239 * (0.12 + 3.28 * k);
      const size = Math.min(18, radius * 0.044);
      const colour = i === RED_RING ? "#ff6b7f" : "#ecf2f6";
      ctx.globalAlpha = k < 0.25 ? k * 4 : 1 - (k - 0.25) * 0.5;
      ctx.font = `500 ${size * 0.92}px ${mono}`;
      WORD.forEach((bit, c) => {
        const angle = k * 0.7 + i * 0.4 + (c / WORD.length) * 2 * Math.PI;
        const x = w / 2 + Math.cos(angle) * radius;
        const y = h / 2 + Math.sin(angle) * radius;
        if (x < -size || y < -size || x > w + size || y > h + size) return;
        ctx.fillStyle = colour;
        if (bit) {
          ctx.fillRect(x - size / 2, y - size * 0.6, size, size * 1.2);
          if (size < 5) return; // too small for its digit
          ctx.fillStyle = "#101f2b";
        }
        ctx.fillText(String(bit), x, y + size * 0.04);
      });
    }
    ctx.globalAlpha = 1;
    if (!still()) frame = requestAnimationFrame(draw);
  };
  draw(performance.now());
  if (still()) document.fonts.ready.then(() => draw(0));
  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
  };
}

/** A number from 0 to 1 that is always the same for the same pair. */
export function noise(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type StreamLine = { text: string; poisoned?: boolean };

/**
 * One character per cell. Each cell turns from text to a hex digit to a bit as it nears the agent's
 * face, and back into text near the pointer. Drawn once, without moving, for people who ask for less motion.
 */
export function drawStream(box: HTMLElement, canvas: HTMLCanvasElement, face: Element, lines: StreamLine[]): () => void {
  const mono = monoFont();
  let pointerX = -999;
  let pointerY = -999;
  let tick = 40;

  const draw = () => {
    const sized = fit(canvas);
    if (!sized || !lines.length) return;
    const [ctx, w, h] = sized;
    const css = getComputedStyle(document.documentElement);
    const [ink, ground, muted, red, redInk] = ["--foreground", "--background", "--muted", "--red", "--red-ink"].map((v) => css.getPropertyValue(v).trim());
    const f = face.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const faceX = f.left - b.left + f.width * 0.12;
    const faceTop = f.top - b.top + f.height * 0.27;
    const lane = (f.height * 0.68) / lines.length;
    const gap = lines.length > 1 ? (h - lane * 1.6) / (lines.length - 1) : 0;
    const fontSize = w < 600 ? 13 : Math.min(21, 14 + w / 320);
    const cell = Math.round(fontSize * 0.72);
    const cells = Math.ceil(faceX / cell);

    lines.forEach(({ text, poisoned }, l) => {
      const source = `${text}    `;
      const from = lane * 0.8 + gap * l;
      const to = faceTop + lane * (l + 0.5);
      const offset = Math.floor(tick * (0.34 + noise(l, 3) * 0.3));
      const colour = poisoned ? red : ink;
      for (let c = 0; c < cells; c++) {
        const k = c / cells;
        const id = c - offset;
        const ch = source[((id % source.length) + source.length) % source.length];
        const code = ch.charCodeAt(0);
        // Lanes close in on the face in whole steps, like cells on a grid.
        const e = Math.min(1, Math.max(0, (k - 0.42) / 0.5));
        const s = e * e * (3 - 2 * e);
        const step = lane / 2;
        const y = s < 1 ? from + Math.round(((to - from) * s) / step) * step : to;
        const x = (c + 0.5) * cell;
        const near = Math.hypot(x - pointerX, y - pointerY) < 74;
        const jitter = noise(id, l) * 0.2;
        const as = near || k < 0.3 + jitter ? "text" : k < 0.56 + jitter ? "hex" : "bit";
        if (as === "text") {
          if (ch === " ") continue;
          ctx.font = `${poisoned ? 600 : 500} ${fontSize}px ${mono}`;
          ctx.fillStyle = colour;
          ctx.fillText(ch, x, y);
        } else if (as === "hex") {
          ctx.font = `500 ${fontSize}px ${mono}`;
          ctx.fillStyle = poisoned ? red : muted;
          ctx.fillText(((code >> (id & 1 ? 4 : 0)) & 15).toString(16), x, y);
        } else {
          const flicker = noise(id, tick >> 3) < 0.12 ? tick : 0;
          const bit = (code >> ((id + flicker) & 7)) & 1;
          const height = Math.min(lane * 0.94, fontSize * 1.35);
          ctx.fillStyle = colour;
          if (bit) {
            ctx.fillRect(c * cell, y - height / 2, cell + 0.5, height);
            ctx.fillStyle = poisoned ? redInk : ground;
          }
          ctx.font = `500 ${Math.min(fontSize, height * 0.86)}px ${mono}`;
          ctx.fillText(String(bit), x, y);
        }
      }
    });
  };

  const onMove = (e: PointerEvent) => {
    const b = box.getBoundingClientRect();
    pointerX = e.clientX - b.left;
    pointerY = e.clientY - b.top;
  };
  const onLeave = () => {
    pointerX = pointerY = -999;
  };
  box.addEventListener("pointermove", onMove);
  box.addEventListener("pointerleave", onLeave);

  let frame = 0;
  let last = 0;
  const loop = (t: number) => {
    if (t - last > 75) {
      last = t;
      const b = box.getBoundingClientRect();
      if (!still() && b.bottom > 0 && b.top < innerHeight) {
        tick++;
        draw();
      }
    }
    frame = requestAnimationFrame(loop);
  };
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const resized = new ResizeObserver(draw);
  resized.observe(canvas);
  dark.addEventListener("change", draw);
  document.fonts.ready.then(draw);
  draw();
  if (!still()) frame = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
    dark.removeEventListener("change", draw);
    box.removeEventListener("pointermove", onMove);
    box.removeEventListener("pointerleave", onLeave);
  };
}

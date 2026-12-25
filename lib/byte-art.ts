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

const mod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * The text of the stream, line by line. Every so often one message, on a random line, turns out to be
 * poisoned: it comes in looking like the rest, turns red, and runs into the agent. Poisoned messages come
 * from `poison`, or are the line's own text without it. A character keeps its id as it moves; its cell is
 * the id plus the line's offset, so the end of a message arrives first.
 */
export function createLanes(lines: string[], poison?: string[], random: () => number = Math.random) {
  const lanes = lines.map((text) => ({ source: `${text}    `, shift: 0 }));
  let bad: { lane: number; text: string; start: number; end: number; turned: number } | null = null;
  let last = -1;
  let next = 0; // the tick the next poisoned message may be picked at
  let first = true;
  const offsetOf = (l: number, tick: number) => Math.floor(tick * (0.34 + noise(l, 3) * 0.3));

  function pick(tick: number, cells: number) {
    // Only between two messages that haven't come in yet, and on a line where that is soon.
    const options = lanes
      .map(({ source, shift }, lane) => {
        const edge = -offsetOf(lane, tick) + (first ? Math.round(cells * 0.25) : 0);
        return { lane, end: edge - mod(edge - shift, source.length), wait: mod(edge - shift, source.length) };
      })
      .filter(({ lane }) => lanes.length === 1 || lane !== last)
      .sort((a, b) => a.wait - b.wait);
    const soon = options.filter(({ wait }) => wait <= 12);
    const { lane, end } = soon.length ? soon[Math.floor(random() * soon.length)] : options[0];
    const text = poison ? `${poison[Math.floor(random() * poison.length)]}    ` : lanes[lane].source;
    bad = { lane, text, start: end - text.length, end, turned: 0 };
    last = lane;
    first = false;
  }

  return {
    offsetOf,
    /** Moves on to this tick. True while a poisoned message is running into the agent. */
    step(tick: number, cells: number): boolean {
      if (!bad) {
        if (tick >= next) pick(tick, cells);
        return false;
      }
      const offset = offsetOf(bad.lane, tick);
      const length = bad.text.trimEnd().length;
      const front = bad.start + length + offset;
      if (!bad.turned && front >= Math.min(length, cells * 0.38)) bad.turned = tick;
      if (bad.start + offset >= cells) {
        lanes[bad.lane].shift = bad.start;
        bad = null;
        next = tick + 25 + Math.floor(random() * 45);
        return false;
      }
      return front >= cells;
    },
    /** The character with this id on a line, and whether it shows as poisoned. Red sweeps back from the front. */
    at(l: number, id: number, tick: number): { ch: string; red: boolean } {
      const { source, shift } = lanes[l];
      if (bad?.lane !== l || id >= bad.end) return { ch: source[mod(id - shift, source.length)], red: false };
      if (id < bad.start) return { ch: source[mod(id - bad.start, source.length)], red: false };
      return { ch: bad.text[id - bad.start], red: bad.turned > 0 && bad.end - id <= (tick - bad.turned + 1) * 5 };
    },
  };
}

/**
 * One character per cell. Each cell turns from text to a hex digit to a bit as it nears the agent's
 * face, and back into text near the pointer. `onHit` hears when a poisoned message reaches the face and when
 * it has passed. Drawn once, without moving, for people who ask for less motion.
 */
export function drawStream(box: HTMLElement, canvas: HTMLCanvasElement, face: Element, text: { lines: string[]; poison?: string[] }, onHit: (hit: boolean) => void): () => void {
  const { lines } = text;
  const lanes = createLanes(lines, text.poison);
  let hit = false;
  // Where the lines end: just inside its round edge.
  let place = { x: 0, top: 0, height: 0 }; // the face at rest: it is knocked back when hit, and the lines shouldn't
  const mono = monoFont();
  let pointerX = -999;
  let pointerY = -999;
  let tick = 40;

  const measure = () => {
    const f = face.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    place = { x: f.left - b.left + f.width * 0.28, top: f.top - b.top + f.height * 0.39, height: f.height };
  };

  const draw = () => {
    const sized = fit(canvas);
    if (!sized || !lines.length) return;
    const [ctx, w, h] = sized;
    const css = getComputedStyle(document.documentElement);
    const [ink, ground, muted, red, redInk] = ["--foreground", "--background", "--muted", "--red", "--red-ink"].map((v) => css.getPropertyValue(v).trim());
    const { x: faceX, top: faceTop } = place;
    const lane = (place.height * 0.52) / lines.length;
    const gap = lines.length > 1 ? (h - lane * 1.6) / (lines.length - 1) : 0;
    const fontSize = w < 600 ? 13 : Math.min(21, 14 + w / 320);
    const cell = Math.round(fontSize * 0.72);
    const cells = Math.ceil(faceX / cell);

    let now = lanes.step(tick, cells);
    // Without motion, the one drawing shows the poisoned line arriving.
    if (still()) while (!now && tick < 5000) now = lanes.step(++tick, cells);
    if (now !== hit) onHit((hit = now));

    lines.forEach((_, l) => {
      const from = lane * 0.8 + gap * l;
      const to = faceTop + lane * (l + 0.5);
      const offset = lanes.offsetOf(l, tick);
      for (let c = 0; c < cells; c++) {
        const k = c / cells;
        const id = c - offset;
        const { ch, red: poisoned } = lanes.at(l, id, tick);
        const colour = poisoned ? red : ink;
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
  const resized = new ResizeObserver(() => {
    measure();
    draw();
  });
  resized.observe(canvas);
  dark.addEventListener("change", draw);
  document.fonts.ready.then(draw);
  measure();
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

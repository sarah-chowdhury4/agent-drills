import { useId } from "react";

const EYES = [84, 135];
const HEAD = { cx: 100, cy: 161, rx: 87, ry: 80 };

const eye = (c: number) =>
  `M${c + 3} 111C${c + 14} 111 ${c + 21} 134 ${c + 21} 155C${c + 21} 178 ${c + 12} 191 ${c} 191C${c - 12} 191 ${c - 21} 178 ${c - 21} 155C${c - 21} 132 ${c - 10} 111 ${c + 3} 111Z`;

function Line({ d, width, className }: { d: string; width: number; className?: string }) {
  return <path className={className} d={d} fill="none" stroke="var(--background)" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />;
}

/** Open eyes, with the lids that blink over them and the crosses they turn into when a poisoned line hits. */
function OpenEye({ c }: { c: number }) {
  return (
    <>
      <g className="face-open">
        <path d={eye(c)} fill="var(--background)" />
        <ellipse className="face-pupil" cx={c + 0.5} cy="159" rx="14.5" ry="27" fill="var(--foreground)" />
        <rect className="face-lid-top" x={c - 24} y="106" width="48" height="0" fill="var(--foreground)" />
        <rect className="face-lid-bottom" x={c - 24} y="195" width="48" height="0" fill="var(--foreground)" />
        <Line className="face-shut" d={`M${c - 17} 158h34`} width={8} />
      </g>
      <Line className="face-cross" d={`M${c - 12} 136l24 30m0 -30l-24 30`} width={9} />
    </>
  );
}

/**
 * The agent: the logo, the speaker in a drill, what the stream runs into, and the verdict. Always decoration.
 * It has no mouth: its eyes say how it feels. They look at the pointer (app/agent-gaze.tsx).
 */
export function AgentFace({ mood = "calm", className = "" }: { mood?: "calm" | "happy" | "sad"; className?: string }) {
  const head = useId();
  return (
    <svg viewBox="-2 -4 206 252" className={`agent-face ${className}`} aria-hidden="true">
      <path d="M87 86Q96 46 129 27" fill="none" stroke="var(--foreground)" strokeWidth="9" strokeLinecap="round" />
      <ellipse cx="133" cy="15" rx="18" ry="12.5" transform="rotate(-8 133 15)" fill="var(--foreground)" />
      <ellipse {...HEAD} fill="var(--foreground)" />
      <clipPath id={head}>
        <ellipse {...HEAD} />
      </clipPath>
      <g clipPath={`url(#${head})`}>
        <g className="face-look">
          {mood === "calm" && EYES.map((c) => <OpenEye key={c} c={c} />)}
          {mood === "happy" && EYES.map((c) => <Line key={c} d={`M${c - 17} 162q17 -36 34 0`} width={11} />)}
          {mood === "sad" && (
            <>
              <Line d="M67 168Q82 164 97 148" width={11} />
              <Line d="M152 168Q137 164 122 148" width={11} />
            </>
          )}
        </g>
      </g>
    </svg>
  );
}

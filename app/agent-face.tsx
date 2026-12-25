const EYES = [66, 134];

function Line({ d, width, className }: { d: string; width: number; className?: string }) {
  return <path className={className} d={d} fill="none" stroke="var(--background)" strokeWidth={width} strokeLinecap="round" />;
}

/**
 * The agent: the logo, the speaker in a drill, what the stream runs into, and the verdict. Always decoration.
 * It has no mouth: its eyes say how it feels. They follow the pointer (app/agent-gaze.tsx), and turn to
 * crosses when a poisoned line hits.
 */
export function AgentFace({ mood = "calm", className = "" }: { mood?: "calm" | "happy" | "sad"; className?: string }) {
  return (
    <svg viewBox="0 0 200 190" className={`agent-face ${className}`} aria-hidden="true">
      <path d="M100 46V20" stroke="var(--foreground)" strokeWidth="12" strokeLinecap="round" />
      <circle cx="100" cy="16" r="13" fill="var(--foreground)" />
      <rect x="6" y="44" width="188" height="142" rx="38" fill="var(--foreground)" />
      <g className="face-look">
        {mood === "calm" &&
          EYES.map((c) => (
            <g key={c}>
              <ellipse className="face-eye" cx={c} cy="110" rx="14" ry="29" fill="var(--background)" />
              <Line className="face-cross" d={`M${c - 12} 100l24 24m0 -24l-24 24`} width={9} />
            </g>
          ))}
        {mood === "happy" && EYES.map((c) => <Line key={c} d={`M${c - 17} 119q17 -28 34 0`} width={10} />)}
        {mood === "sad" && (
          <>
            <Line d="M49 120Q65 118 80 103" width={10} />
            <Line d="M151 120Q135 118 120 103" width={10} />
          </>
        )}
      </g>
    </svg>
  );
}

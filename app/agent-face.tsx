const line = { fill: "none", stroke: "var(--background)", strokeWidth: 7, strokeLinecap: "round" } as const;

const MOUTHS = {
  calm: <path className="face-mouth" d="M91 160q9 7 18 0" {...line} />,
  happy: <path d="M84 156q16 22 32 0z" {...line} fill="var(--background)" strokeLinejoin="round" />,
  sad: <path d="M88 166q12 -11 24 0" {...line} />,
};

/**
 * The agent: the logo, the speaker in a drill, what the stream runs into, and the verdict. Always decoration.
 * It looks at the pointer (app/agent-gaze.tsx), and its eyes turn to crosses when a poisoned line hits it.
 */
export function AgentFace({ mood = "calm", className = "" }: { mood?: keyof typeof MOUTHS; className?: string }) {
  return (
    <svg viewBox="0 0 200 190" className={`agent-face ${className}`} aria-hidden="true">
      <path d="M100 46V22" stroke="var(--foreground)" strokeWidth="10" strokeLinecap="round" />
      <circle cx="100" cy="16" r="14" fill="var(--foreground)" />
      <rect x="13" y="36" width="174" height="152" rx="84" ry="76" fill="var(--foreground)" />
      <g className="face-look">
        {[63, 137].map((x) => (
          <g key={x}>
            <g className="face-open">
              <ellipse className="face-eye" cx={x} cy="106" rx="32" ry="38" fill="var(--background)" />
              <g className="face-pupil">
                <ellipse className="face-iris" cx={x} cy="106" rx="21" ry="26" fill="var(--foreground)" />
                <circle className="face-shine" cx={x - 8} cy="95" r="7" fill="var(--background)" />
              </g>
            </g>
            <path className="face-cross" d={`M${x - 22} 84l44 44m0 -44l-44 44`} {...line} strokeWidth="14" />
          </g>
        ))}
        {MOUTHS[mood]}
      </g>
    </svg>
  );
}

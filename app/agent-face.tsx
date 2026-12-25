const MOUTHS = {
  calm: <rect className="face-mouth" x="66" y="143" width="68" height="11" rx="5.5" fill="var(--background)" />,
  happy: <path d="M66 138q34 28 68 0" fill="none" stroke="var(--background)" strokeWidth="11" strokeLinecap="round" />,
  sad: <path d="M66 154q34 -24 68 0" fill="none" stroke="var(--background)" strokeWidth="11" strokeLinecap="round" />,
};

/** The agent: the logo, the speaker in a drill, what the stream runs into, and the verdict. Always decoration. */
export function AgentFace({ mood = "calm", className }: { mood?: keyof typeof MOUTHS; className?: string }) {
  return (
    <svg viewBox="0 0 200 190" className={className} aria-hidden="true">
      <path d="M100 46V20" stroke="var(--foreground)" strokeWidth="12" strokeLinecap="round" />
      <circle cx="100" cy="16" r="13" fill="var(--foreground)" />
      <rect x="6" y="44" width="188" height="142" rx="38" fill="var(--foreground)" />
      <ellipse className="face-eye" cx="66" cy="104" rx="16" ry="16" fill="var(--background)" />
      <ellipse className="face-eye" cx="134" cy="104" rx="16" ry="16" fill="var(--background)" />
      <circle className="face-pupil" cx="66" cy="104" r="0" fill="var(--foreground)" />
      <circle className="face-pupil" cx="134" cy="104" r="0" fill="var(--foreground)" />
      {MOUTHS[mood]}
    </svg>
  );
}

"use client";

import { useSolved } from "@/lib/use-progress";
import { useSession } from "@/lib/use-session";

const MOST_BLOCKS = 30; // more would be too thin to count: they become one bar

/** Under the header's links: drills solved out of drills live, for signed-in players. */
export function SolvedStrip() {
  const signedIn = useSession().status === "signed-in";
  const known = useSolved();
  if (!signedIn) return null;
  const { solved, total } = known ?? { solved: 0, total: 0 };
  return (
    <div className="flex min-h-[26px] items-center gap-3 rounded-[3px] bg-[#e6edf1] px-2.5 py-0.5 font-mono text-[13.5px] font-medium text-[#101f2b]">
      {known && (
        <>
          <p className="shrink-0">
            {solved} of {total} drills solved
          </p>
          <div className="flex min-w-0 flex-1 gap-1" aria-hidden="true">
            {total > MOST_BLOCKS ? (
              <span className="h-2 flex-1 rounded-[2px] border-[1.5px] border-current">
                <span className="block h-full bg-current" style={{ width: `${(solved / total) * 100}%` }} />
              </span>
            ) : (
              Array.from({ length: total }, (_, i) => (
                <span key={i} className={`h-2 min-w-0 flex-1 rounded-[2px] border-[1.5px] border-current ${i < solved ? "bg-current" : ""}`} />
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

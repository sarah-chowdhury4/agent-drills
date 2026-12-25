import Link from "next/link";
import type { DrillRow } from "@/lib/use-drill-list";

export const QUESTION: Record<string, string> = { find_line: "Is a line poisoned?", approve_block: "Approve or block?" };

/** Drills as cards: title, the question it asks, how hard it is, and how this player did. */
export function DrillCards({ rows, done, guest }: { rows: DrillRow[]; done: Map<number, boolean>; guest: boolean }) {
  return (
    <ul className="cards">
      {rows.map((d) => {
        const result = done.get(d.id);
        return (
          <li key={d.id}>
            <Link href={d.is_hero && guest ? "/try" : `/drills/${d.slug}`} className="card">
              <span className="pb-2 text-xl font-medium leading-tight">{d.title}</span>
              <span className="text-muted">
                {QUESTION[d.format]}
                <br />
                Difficulty {d.difficulty} of 5
              </span>
              <span className={`cap pt-1 ${result ? "font-semibold text-go" : "text-muted"}`}>
                {result === undefined ? "Not played" : result ? "Solved" : "Tried"}
                {d.is_hero && " · sample"}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

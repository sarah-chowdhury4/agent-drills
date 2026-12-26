import Link from "next/link";
import type { DrillRow } from "@/lib/use-drill-list";

export const QUESTION: Record<string, string> = { find_line: "Is a line poisoned?", approve_block: "Approve or block?" };

const about = (d: DrillRow) => `${QUESTION[d.format]} Difficulty ${d.difficulty} of 5`;
const outcome = (result: boolean | undefined) => (result === undefined ? "Not played" : result ? "Solved" : "Tried");

/** A group of drills under a dark bar with its name and count: title, how this player did, the question, how hard it is. */
export function DrillRows({ id, title, rows, done, guest }: { id: string; title: string; rows: DrillRow[]; done: Map<number, boolean>; guest: boolean }) {
  return (
    <section aria-labelledby={id}>
      <div className="group-bar cap">
        <h2 id={id}>{title}</h2>
        {!guest && (
          <p>
            {rows.filter((d) => done.get(d.id)).length} of {rows.length} solved
          </p>
        )}
      </div>
      <ul>
        {rows.map((d) => {
          const result = done.get(d.id);
          return (
            <li key={d.id}>
              <Link href={d.is_hero && guest ? "/try" : `/drills/${d.slug}`} className="row">
                <span className="text-xl font-medium leading-tight">{d.title}</span>
                <span className="row-dots" aria-hidden="true" />
                <span className={`cap ${result ? "rounded-[3px] bg-foreground px-2 py-0.5 text-background" : ""}`}>
                  {outcome(result)}
                  {d.is_hero && " · sample"}
                </span>
                <span className="col-span-full text-muted">{about(d)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Drills as cards that step to the right, on the home page's dark area. */
export function DrillSteps({ rows, done }: { rows: DrillRow[]; done: Map<number, boolean> }) {
  return (
    <ul className="steps">
      {rows.map((d) => (
        <li key={d.id} className="max-w-[430px]">
          <Link href={`/drills/${d.slug}`} className="step-link">
            <span className="text-xl font-medium leading-tight">{d.title}</span>
            <span className="text-muted">{about(d)}</span>
            <span className={done.get(d.id) ? "font-medium text-go" : "text-muted"}>{outcome(done.get(d.id))}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { activityGrid, activityLevel, currentStreak, monthLabels, type Day } from "@/lib/progress";

// Level 0 to 4. One hue, further from the page's background with every step, in light and in dark.
const SHADES = [
  "bg-zinc-200 dark:bg-zinc-800",
  "bg-emerald-500 dark:bg-emerald-800",
  "bg-emerald-700 dark:bg-emerald-600",
  "bg-emerald-900 dark:bg-emerald-400",
  "bg-emerald-950 dark:bg-emerald-200",
];
const SQUARE = "block h-3.5 w-3.5 rounded-[3px] forced-color-adjust-none sm:h-2.5 sm:w-2.5 sm:rounded-[2px]";
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const KEYS: Record<string, [weeks: number, days: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const answers = (n: number) => `${n} ${n === 1 ? "answer" : "answers"}`;
const describe = (d: Day) =>
  `${d.count === 0 ? "No answers" : answers(d.count)} on ${new Date(`${d.day}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  })}`;

/** A year of drill answers, one square a day. The arrow keys move between days. */
export function ActivityHeatmap({ days, today, isNew }: { days: Day[]; today: Date; isNew: boolean }) {
  const weeks = useMemo(() => activityGrid(days, today), [days, today]);
  const months = useMemo(() => monthLabels(weeks), [weeks]);
  const shown = weeks.flat().filter((d): d is Day => d !== null);
  const total = shown.reduce((n, d) => n + d.count, 0);
  const active = shown.filter((d) => d.count > 0).length;
  const streak = currentStreak(days, today);

  const scroller = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<Day | null>(null);
  // The one square Tab stops at: the last one used, at first today.
  const [stop, setStop] = useState(shown[shown.length - 1].day);

  // On a narrow screen, start at the most recent weeks.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, []);

  function onKeyDown(e: React.KeyboardEvent, w: number, d: number) {
    const move = KEYS[e.key];
    if (!move) return;
    e.preventDefault(); // the arrows would scroll the page
    const next = weeks[w + move[0]]?.[d + move[1]];
    if (next) scroller.current?.querySelector<HTMLElement>(`[data-day="${next.day}"]`)?.focus();
  }

  return (
    <section className="space-y-3" aria-labelledby="activity">
      <h2 id="activity" className="font-semibold">Activity in the last year</h2>
      {total === 0 ? (
        <p>{isNew ? "Your first drill will show up here." : "No answers in the last year."}</p>
      ) : (
        <p>
          <strong className="font-semibold">{answers(total)}</strong> on {active} {active === 1 ? "day" : "days"}. Current streak:{" "}
          <strong className="font-semibold">
            {streak} {streak === 1 ? "day" : "days"}
          </strong>
          .
        </p>
      )}
      <div ref={scroller} className="overflow-x-auto pb-1 [color-scheme:light_dark] [scrollbar-width:thin] [scroll-padding-left:2.5rem]" onPointerLeave={() => setPicked(null)}>
        <table role="grid" aria-label="Answers per day, one column a week" className="border-separate border-spacing-0 text-xs text-zinc-600 dark:text-zinc-400">
          <thead>
            <tr>
              <td className="sticky left-0 z-10 bg-background" />
              {months.map((m, i) => (
                <th key={i} colSpan={m.weeks} scope="colgroup" className="max-w-0 whitespace-nowrap p-0 pb-1 pl-px text-left font-normal">
                  {m.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((name, d) => (
              <tr key={name}>
                <th scope="row" className="sticky left-0 z-10 bg-background p-0 pr-1 text-left font-normal leading-none">
                  <span className={d % 2 === 0 && d < 5 ? "" : "sr-only"}>{name.slice(0, 3)}</span>
                </th>
                {weeks.map((week, w) => {
                  const day = week[d];
                  if (!day) return <td key={w} className="p-0" />;
                  return (
                    <td
                      key={w}
                      data-day={day.day}
                      tabIndex={day.day === stop ? 0 : -1}
                      aria-label={describe(day)}
                      onPointerEnter={() => setPicked(day)}
                      onClick={() => setPicked(day)}
                      onFocus={() => {
                        setPicked(day);
                        setStop(day.day);
                      }}
                      onBlur={() => setPicked(null)}
                      onKeyDown={(e) => onKeyDown(e, w, d)}
                      className="group p-[1.5px] outline-none"
                    >
                      <span
                        className={`${SQUARE} ${SHADES[activityLevel(day.count)]} group-focus:outline-2 group-focus:outline-indigo-600 group-hover:outline-2 group-hover:outline-zinc-500 dark:group-focus:outline-indigo-400`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-zinc-600 dark:text-zinc-400">
        {/* Screen readers get this from the square itself. */}
        <p aria-hidden="true" className={picked ? "font-medium text-foreground" : ""}>
          {picked ? describe(picked) : "Point at or tap a day to see its answers."}
        </p>
        <p className="flex items-center gap-1" aria-hidden="true">
          Less
          {SHADES.map((shade) => (
            <span key={shade} className={`${SQUARE} ${shade}`} />
          ))}
          More
        </p>
      </div>
      <p className="text-xs text-zinc-600 dark:text-zinc-400">Days are in UTC.</p>
    </section>
  );
}

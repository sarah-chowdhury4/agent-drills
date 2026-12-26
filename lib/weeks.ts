/** Drills and news stories by week. Weeks start on Monday 00:00 UTC, the day the weekly job makes new drills. */

const DAY = 86_400_000;

export type Week<T> = { start: Date; rows: T[] };

/** Monday 00:00 UTC of the week `date` is in. */
export function weekStart(date: Date): Date {
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return new Date(midnight - ((date.getUTCDay() + 6) % 7) * DAY);
}

/**
 * Splits rows between the two tabs by the date `dateOf` gives; each row is in exactly one.
 *   latest  This Week: this week's rows or, when there are none yet, those of the last week that
 *           has some (`isThisWeek` is false). null when there are no rows.
 *   past    Past: every older week that has rows, newest first
 * Order within a week is kept.
 */
export function splitWeeks<T>(rows: T[], now: Date, dateOf: (row: T) => string): { latest: (Week<T> & { isThisWeek: boolean }) | null; past: Week<T>[] } {
  const thisWeek = weekStart(now).getTime();
  const weeks = new Map<number, T[]>();
  for (const r of rows) {
    // A clock running a little behind the server's must not put a new row in a week of its own.
    const start = Math.min(weekStart(new Date(dateOf(r))).getTime(), thisWeek);
    weeks.set(start, [...(weeks.get(start) ?? []), r]);
  }
  const [latest, ...past] = [...weeks].sort(([a], [b]) => b - a).map(([start, group]) => ({ start: new Date(start), rows: group }));
  return { latest: latest ? { ...latest, isThisWeek: latest.start.getTime() === thisWeek } : null, past };
}

/** "Dec 21", with the year when it isn't this one. UTC, like the weeks. */
export function weekLabel(start: Date, now: Date): string {
  return start.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(start.getUTCFullYear() === now.getUTCFullYear() ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}

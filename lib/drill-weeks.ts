/** Published drills by week. Weeks start on Monday 00:00 UTC, the day the weekly job makes new ones. */

const DAY = 86_400_000;

export type DrillWeek<T> = { start: Date; rows: T[] };

/** Monday 00:00 UTC of the week `date` is in. */
export function weekStart(date: Date): Date {
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return new Date(midnight - ((date.getUTCDay() + 6) % 7) * DAY);
}

/**
 * Splits drills between the two tabs; each drill is in exactly one.
 *   latest  This Week: this week's drills or, when there are none yet, those of the last week that
 *           has some (`isThisWeek` is false). null when nothing is published.
 *   past    Past Drills: every older week that has drills, newest first
 * Order within a week is kept.
 */
export function splitWeeks<T extends { published_at: string }>(rows: T[], now: Date): { latest: (DrillWeek<T> & { isThisWeek: boolean }) | null; past: DrillWeek<T>[] } {
  const thisWeek = weekStart(now).getTime();
  const weeks = new Map<number, T[]>();
  for (const r of rows) {
    // A clock running a little behind the server's must not put a new drill in a week of its own.
    const start = Math.min(weekStart(new Date(r.published_at)).getTime(), thisWeek);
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

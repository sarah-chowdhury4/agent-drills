/** What my_progress() returns (see the progress_live_total migration). */
export type Progress = {
  played: number;
  solved: number;
  /** Drills live on the site now. */
  total: number;
  by_difficulty: { level: "easy" | "medium" | "hard"; total: number; solved: number }[];
  /** Slug of the drill to play next; null when all are solved. */
  next: string | null;
  first_try: number;
  by_attack: { attack: string; played: number; solved: number }[];
  days: { day: string; count: number }[];
  month: { published: number; solved: number };
};

export const GRID_WEEKS = 12;

/**
 * The activity grid: GRID_WEEKS columns of 7 days (Monday first), ending with the week of `today`.
 * Days after today are null. Dates are UTC, like the server's.
 */
export function activityGrid(days: Progress["days"], today: Date): ({ day: string; count: number } | null)[][] {
  const counts = new Map(days.map((d) => [d.day, d.count]));
  const t = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const mondayOffset = (t.getUTCDay() + 6) % 7;
  const start = new Date(t.getTime() - (mondayOffset + 7 * (GRID_WEEKS - 1)) * 86_400_000);
  const weeks: ({ day: string; count: number } | null)[][] = [];
  for (let w = 0; w < GRID_WEEKS; w++) {
    const week: ({ day: string; count: number } | null)[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getTime() + (w * 7 + d) * 86_400_000);
      const key = date.toISOString().slice(0, 10);
      week.push(date > t ? null : { day: key, count: counts.get(key) ?? 0 });
    }
    weeks.push(week);
  }
  return weeks;
}

/** The monthly line: how current the player is, not a rank. */
export function monthLine(month: Progress["month"]): string {
  if (month.published === 0) return "No new drills have been published this month yet.";
  if (month.solved >= month.published) return `You're up to date: you've solved all ${month.published} of this month's drills.`;
  return `You've solved ${month.solved} of this month's ${month.published} drills.`;
}

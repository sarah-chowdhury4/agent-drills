/** What my_progress() returns (see the progress_year_of_activity migration). */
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

export type Day = { day: string; count: number };

export const GRID_WEEKS = 53;
const DAY_MS = 86_400_000;
const utcDay = (t: Date) => Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());

/**
 * The activity grid: GRID_WEEKS columns of 7 days (Monday first), ending with the week of `today`.
 * Days after today are null. Dates are UTC, like the server's.
 */
export function activityGrid(days: Day[], today: Date): (Day | null)[][] {
  const counts = new Map(days.map((d) => [d.day, d.count]));
  const t = utcDay(today);
  const start = t - (((today.getUTCDay() + 6) % 7) + 7 * (GRID_WEEKS - 1)) * DAY_MS;
  return Array.from({ length: GRID_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = start + (w * 7 + d) * DAY_MS;
      const day = new Date(date).toISOString().slice(0, 10);
      return date > t ? null : { day, count: counts.get(day) ?? 0 };
    }),
  );
}

/** Month names over the grid: each covers the weeks whose Monday is in it. Too narrow for its name: "". */
export function monthLabels(weeks: (Day | null)[][]): { label: string; weeks: number }[] {
  const months: { key: string; weeks: number }[] = [];
  for (const [monday] of weeks) {
    const key = monday!.day.slice(0, 7); // never null: a week in the grid has begun
    if (months.at(-1)?.key === key) months.at(-1)!.weeks++;
    else months.push({ key, weeks: 1 });
  }
  return months.map(({ key, weeks }) => ({
    label: weeks < 3 ? "" : new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
    weeks,
  }));
}

/** Shade of a day, 0 (none) to 4. Fixed steps, so a colour means the same for everyone. */
export function activityLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  return count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
}

/** Days in a row with an answer, up to today; a day that isn't over yet doesn't break it. */
export function currentStreak(days: Day[], today: Date): number {
  const active = new Set(days.filter((d) => d.count > 0).map((d) => d.day));
  const has = (t: number) => active.has(new Date(t).toISOString().slice(0, 10));
  let t = utcDay(today);
  if (!has(t)) t -= DAY_MS;
  let streak = 0;
  for (; has(t); t -= DAY_MS) streak++;
  return streak;
}

/** The monthly line: how current the player is, not a rank. */
export function monthLine(month: Progress["month"]): string {
  if (month.published === 0) return "No new drills have been published this month yet.";
  if (month.solved >= month.published) return `You're up to date: you've solved all ${month.published} of this month's drills.`;
  return `You've solved ${month.solved} of this month's ${month.published} drills.`;
}

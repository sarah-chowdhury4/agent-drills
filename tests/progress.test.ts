import { describe, expect, it } from "vitest";
import { activityGrid, activityLevel, currentStreak, monthLabels, monthLine } from "../lib/progress";

const on = (...days: string[]) => days.map((day) => ({ day, count: 1 }));

describe("profile", () => {
  it("the activity grid is 53 weeks ending with this one, Monday first, future days empty", () => {
    const weeks = activityGrid([{ day: "2026-12-22", count: 3 }, { day: "2026-12-21", count: 1 }], new Date("2026-12-22T15:00:00Z"));
    expect(weeks).toHaveLength(53);
    const last = weeks[52];
    expect(last[0]).toEqual({ day: "2026-12-21", count: 1 }); // Monday
    expect(last[1]).toEqual({ day: "2026-12-22", count: 3 });
    expect(last[2]).toBeNull();
    expect(weeks[0][0]?.day).toBe("2025-12-22"); // 52 weeks before that Monday
  });

  it("the grid never needs more than the 370 days before today that the server sends", () => {
    for (let d = 1; d <= 7; d++) {
      const today = new Date(Date.UTC(2026, 11, d, 23, 59));
      const first = new Date(`${activityGrid([], today)[0][0]!.day}T00:00:00Z`);
      expect((Date.UTC(2026, 11, d) - first.getTime()) / 86_400_000).toBeLessThanOrEqual(370);
    }
  });

  it("month names cover all 53 weeks, with none on a month too narrow for it", () => {
    const months = monthLabels(activityGrid([], new Date("2026-12-25T00:00:00Z")));
    expect(months.reduce((n, m) => n + m.weeks, 0)).toBe(53);
    expect(months[0]).toEqual({ label: "", weeks: 2 }); // Dec 22 and 29, 2025
    expect(months.slice(1).map((m) => m.label)).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  });

  it("five shades", () => {
    expect([0, 1, 2, 3, 4, 6, 7, 50].map(activityLevel)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("the streak runs to today or yesterday, across a new year, and stops at a gap", () => {
    const now = new Date("2027-01-02T00:30:00Z");
    expect(currentStreak([], now)).toBe(0);
    expect(currentStreak(on("2027-01-02"), now)).toBe(1);
    expect(currentStreak(on("2026-12-30", "2026-12-31", "2027-01-01"), now)).toBe(3); // nothing yet today
    expect(currentStreak(on("2026-12-29", "2026-12-31", "2027-01-01", "2027-01-02"), now)).toBe(3);
    expect(currentStreak(on("2026-12-31"), now)).toBe(0);
  });

  it("the monthly line says how current you are", () => {
    expect(monthLine({ published: 0, solved: 0 })).toMatch(/No new drills/);
    expect(monthLine({ published: 4, solved: 1 })).toBe("You've solved 1 of this month's 4 drills.");
    expect(monthLine({ published: 2, solved: 2 })).toMatch(/up to date/);
  });
});

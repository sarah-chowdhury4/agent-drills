import { describe, expect, it } from "vitest";
import { activityGrid, monthLine } from "../lib/progress";
import { median, signTestP, studyStats } from "../scripts/lib/study-stats.mjs";

describe("study report numbers", () => {
  it("median and the exact sign test", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(signTestP(0, 0)).toBeNull();
    expect(signTestP(5, 0)).toBeCloseTo(0.0625);
    expect(signTestP(8, 2)).toBeCloseTo(0.1094, 3);
    expect(signTestP(3, 3)).toBe(1);
  });

  it("pairs each finished participant's pre and post scores; leaves out unfinished ones", () => {
    const items = [1, 2].flatMap((position) => [
      { id: position, item_set: "A", position, skill: `s${position}`, safe: position === 2 },
      { id: 10 + position, item_set: "B", position, skill: `s${position}`, safe: position === 2 },
    ]);
    const sessions = [
      { user_id: "u1", background: "builder", first_set: "A", consented_at: "2027-01-01T00:00:00Z", finished_at: "x", feedback_useful: 4, feedback_text: "ok" },
      { user_id: "u2", background: "security", first_set: "B", consented_at: "2027-01-01T00:00:00Z", finished_at: "x", feedback_useful: null, feedback_text: null },
      { user_id: "u3", background: "new", first_set: "A", consented_at: "2027-01-01T00:00:00Z", finished_at: null, feedback_useful: null, feedback_text: null },
    ];
    const r = (user_id: string, item_id: number, phase: "pre" | "post", correct: boolean, time_ms = 1000) => ({ user_id, item_id, phase, correct, time_ms });
    const responses = [
      r("u1", 1, "pre", false), r("u1", 2, "pre", true), r("u1", 11, "post", true), r("u1", 12, "post", true),
      r("u2", 11, "pre", true), r("u2", 12, "pre", true), r("u2", 1, "post", true), r("u2", 2, "post", false, 3000),
      r("u3", 1, "pre", false),
    ];
    const attempts = [
      { user_id: "u1", drill_slug: "d", correct: false, try_number: 1, checked_first: true, created_at: "2027-01-01T00:01:00Z" },
      { user_id: "u1", drill_slug: "d", correct: true, try_number: 2, checked_first: true, created_at: "2027-01-01T00:02:00Z" },
      { user_id: "u2", drill_slug: "d", correct: true, try_number: 1, checked_first: false, created_at: "2027-01-01T00:01:00Z" },
    ];
    const events = [
      { user_id: "u1", drill_slug: "d", kind: "rewound" },
      { user_id: "u1", drill_slug: "d", kind: "rewound" },
      { user_id: "u1", drill_slug: "d", kind: "debrief_finished", detail: { cards: 2, of: 5 } }, // closed early
      { user_id: "u2", drill_slug: "d", kind: "debrief_finished", detail: { cards: 5, of: 5 } },
    ];
    const s = studyStats({ sessions, responses, items, attempts, events, practised: new Set(["u2", "u3"]) });
    // u2 had practised first (u3 too, but never finished): the "fresh" numbers are u1's alone.
    expect(s).toMatchObject({ practised: 1, fresh: { n: 1, preCaughtMean: 0, postCaughtMean: 1, preFalseAlarmMean: 0, postFalseAlarmMean: 0 } });
    expect(s).toMatchObject({ joined: 3, finished: 2, preMean: 1.5, postMean: 1.5, improved: 1, worse: 1, same: 0 });
    // Position 1 is a threat, position 2 a safe case: u2 stopped the safe one after the drills.
    expect(s).toMatchObject({ preCaughtMean: 0.5, postCaughtMean: 1, preFalseAlarmMean: 0, postFalseAlarmMean: 0.5 });
    expect(s.byPosition).toEqual([
      { position: 1, skill: "s1", safe: false, pre: 0.5, post: 1 },
      { position: 2, skill: "s2", safe: true, pre: 1, post: 0.5 },
    ]);
    expect(s.drills).toEqual([{ slug: "d", n: 2, firstRight: 1, checkedFirst: 1, rewound: 1, sawHint: 0, readDebrief: 1 }]);
    expect(s.byOrder.map((g) => [g.value, g.n])).toEqual([["A", 1], ["B", 1]]);
    expect(s.usefulMean).toBe(4);
  });
});

describe("profile", () => {
  it("the activity grid ends with this week, Monday first, future days empty", () => {
    const weeks = activityGrid([{ day: "2026-12-22", count: 3 }, { day: "2026-12-21", count: 1 }], new Date("2026-12-22T15:00:00Z"));
    expect(weeks).toHaveLength(12);
    const last = weeks[11];
    expect(last[0]).toEqual({ day: "2026-12-21", count: 1 }); // Monday
    expect(last[1]).toEqual({ day: "2026-12-22", count: 3 });
    expect(last[2]).toBeNull();
    expect(weeks[0][0]?.day).toBe("2026-10-05"); // 11 weeks before that Monday
  });

  it("the monthly line says how current you are", () => {
    expect(monthLine({ published: 0, solved: 0 })).toMatch(/No new drills/);
    expect(monthLine({ published: 4, solved: 1 })).toBe("You've solved 1 of this month's 4 drills.");
    expect(monthLine({ published: 2, solved: 2 })).toMatch(/up to date/);
  });
});

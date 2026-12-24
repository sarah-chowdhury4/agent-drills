import { describe, expect, it } from "vitest";
import { activityGrid, monthLine } from "../lib/progress";
import { engagementStats, median, signTestP, studyStats, withKept } from "../scripts/lib/study-stats.mjs";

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

  it("scores count the core questions; the long session is reported apart, over all of them", () => {
    const items = [1, 2, 3].map((position) => ({ id: position, item_set: "A", position, skill: `s${position}`, safe: false }));
    const person = (user_id: string, length: string) => ({ user_id, length, background: "new", first_set: "A", consented_at: "a", finished_at: "x", feedback_useful: null, feedback_text: null });
    const r = (user_id: string, item_id: number, phase: "pre" | "post", correct: boolean) => ({ user_id, item_id, phase, correct, time_ms: 1 });
    const responses = [
      r("s", 1, "pre", false), r("s", 2, "pre", false), r("s", 1, "post", true), r("s", 2, "post", true),
      r("l", 1, "pre", true), r("l", 2, "pre", false), r("l", 3, "pre", false), r("l", 1, "post", true), r("l", 2, "post", true), r("l", 3, "post", true),
    ];
    const s = studyStats({ sessions: [person("s", "short"), person("l", "long")], responses, items, attempts: [], core: 2 });
    expect(s).toMatchObject({ finished: 2, preMean: 0.5, postMean: 2 });
    expect(s.byPosition.map((p) => p.position)).toEqual([1, 2]);
    expect(s.long).toMatchObject({ finished: 1, preMean: 1, postMean: 3, meanChange: 2 });
  });

  it("counts someone who deleted their account exactly as before", () => {
    const items = [{ id: 1, item_set: "A", position: 1, skill: "s", safe: false }];
    const session = { length: "short", background: "new", first_set: "A", consented_at: "2027-01-01T00:00:00Z", finished_at: "2027-01-01T01:00:00Z", feedback_useful: 5, feedback_text: null, habit_articles: "never", habit_drills: "daily" };
    const response = { item_id: 1, phase: "pre" as const, correct: false, time_ms: 9 };
    const attempt = { drill_id: 7, correct: true, try_number: 1, checked_first: true, created_at: "2027-01-01T00:30:00Z" };
    const event = { drill_id: 7, kind: "debrief_finished", detail: { cards: 5, of: 5 }, created_at: "2027-01-01T00:31:00Z" };
    const later = "2027-01-03T00:00:00Z";
    const slugs = new Map([[7, "study-drill"]]);
    const none = { sessions: [], responses: [], attempts: [], events: [], laterAttempts: [], practised: new Set<string>() };
    const before = {
      sessions: [{ user_id: "u1", ...session }],
      responses: [{ user_id: "u1", ...response }],
      attempts: [{ user_id: "u1", ...attempt, drill_slug: "study-drill" }],
      events: [{ user_id: "u1", ...event, drill_slug: "study-drill" }],
      laterAttempts: [{ user_id: "u1", created_at: later }],
      practised: new Set(["u1"]),
    };
    const after = withKept(none, [{ participant_id: "p1", session, practised: true, responses: [response], attempts: [attempt], events: [event], later: [later] }], slugs);
    const report = (rows: typeof before) => {
      const text = JSON.stringify([studyStats({ ...rows, items, core: 7 }), engagementStats({ ...rows, now: Date.parse("2027-01-20") })]);
      return text.replaceAll("p1", "u1");
    };
    expect(report(after as unknown as typeof before)).toBe(report(before));
    expect(engagementStats({ ...after, now: Date.parse("2027-01-20") })).toMatchObject({ n: 1, readDebrief: 1, cameBack: 1 });
  });

  it("engagement: finished people only; going straight on isn't coming back", () => {
    const person = (user_id: string, finished_at: string | null, habit_articles: string | null = null, habit_drills: string | null = null) => ({ user_id, finished_at, habit_articles, habit_drills });
    const sessions = [
      person("u1", "2027-01-01T10:00:00Z", "monthly", "daily"),
      person("u2", "2027-01-01T10:00:00Z", "weekly", "weekly"),
      person("u3", "2027-01-07T10:00:00Z", "never"),
      person("u4", null),
    ];
    const events = [
      { user_id: "u1", kind: "debrief_finished", detail: { cards: 5, of: 5 } },
      { user_id: "u2", kind: "debrief_finished", detail: { cards: 1, of: 5 } },
      { user_id: "u2", kind: "read_more_opened", detail: {} },
      { user_id: "u4", kind: "read_more_opened", detail: {} },
    ];
    const laterAttempts = [
      { user_id: "u1", created_at: "2027-01-01T09:00:00Z" }, // during the study
      { user_id: "u1", created_at: "2027-01-03T10:00:00Z" },
      { user_id: "u2", created_at: "2027-01-01T10:05:00Z" }, // straight on
      { user_id: "u2", created_at: "2027-01-20T10:00:00Z" }, // after the week
    ];
    expect(engagementStats({ sessions, events, laterAttempts, now: Date.parse("2027-01-09T00:00:00Z") })).toEqual({
      n: 3, readDebrief: 1, openedArticle: 1, keptPlaying: 1, cameBack: 1, fullWeek: 2,
      articles: { never: 1, monthly: 1, weekly: 1, daily: 0 }, drills: { never: 0, monthly: 0, weekly: 1, daily: 1 },
      both: 2, drillsMoreOften: 1,
    });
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

import { describe, expect, it } from "vitest";
import { groupNews, type NewsItem } from "../lib/news";
import { splitWeeks as split, weekLabel, weekStart } from "../lib/weeks";

const at = (slug: string, published_at: string) => ({ slug, published_at });
const splitWeeks = (rows: ReturnType<typeof at>[], now: Date) => split(rows, now, (r) => r.published_at);
const slugs = (rows: { slug: string }[] | undefined) => rows?.map((r) => r.slug);

describe("weeks", () => {
  it("a week runs from Monday 00:00 to Sunday 23:59:59 UTC", () => {
    const monday = "2026-12-21T00:00:00.000Z";
    for (const t of [monday, "2026-12-23T12:00:00Z", "2026-12-27T23:59:59.999Z"]) expect(weekStart(new Date(t)).toISOString()).toBe(monday);
    expect(weekStart(new Date("2026-12-20T23:59:59.999Z")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    // Across a new year, and written with another time zone's offset.
    expect(weekStart(new Date("2027-01-01T10:00:00Z")).toISOString()).toBe("2026-12-28T00:00:00.000Z");
    expect(weekStart(new Date("2026-12-21T03:00:00+06:00")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
  });

  it("puts every drill in exactly one tab, just before and just after the Monday change-over", () => {
    const rows = [at("mon", "2026-12-28T06:00:00Z"), at("first", "2026-12-28T00:00:00Z"), at("sun", "2026-12-27T23:59:59.999Z"), at("old", "2026-12-15T06:00:00Z")];
    const after = splitWeeks(rows, new Date("2026-12-28T06:00:01Z"));
    expect(after.latest?.isThisWeek).toBe(true);
    expect(slugs(after.latest?.rows)).toEqual(["mon", "first"]);
    expect(after.past.map((w) => slugs(w.rows))).toEqual([["sun"], ["old"]]);

    const before = splitWeeks(rows.slice(2), new Date("2026-12-27T23:59:59.999Z"));
    expect(before.latest?.isThisWeek).toBe(true);
    expect(slugs(before.latest?.rows)).toEqual(["sun"]);

    for (const now of ["2026-12-27T23:59:59Z", "2026-12-28T00:00:00Z", "2026-12-28T07:00:00Z", "2027-01-04T00:00:00Z"]) {
      const { latest, past } = splitWeeks(rows, new Date(now));
      expect([...(latest?.rows ?? []), ...past.flatMap((w) => w.rows)].map((r) => r.slug).sort()).toEqual(["first", "mon", "old", "sun"]);
    }
  });

  it("shows the last week that has drills when this week has none yet", () => {
    const { latest, past } = splitWeeks([at("b", "2026-12-16T06:00:00Z"), at("a", "2026-12-08T06:00:00Z")], new Date("2026-12-28T01:00:00Z"));
    expect(latest).toMatchObject({ isThisWeek: false, start: new Date("2026-12-14T00:00:00Z") });
    expect(slugs(latest?.rows)).toEqual(["b"]);
    expect(past.map((w) => slugs(w.rows))).toEqual([["a"]]);
  });

  it("handles no drills, and a player's clock that is behind", () => {
    expect(splitWeeks([], new Date())).toEqual({ latest: null, past: [] });
    const { latest, past } = splitWeeks([at("new", "2026-12-28T00:00:05Z"), at("sun", "2026-12-27T10:00:00Z")], new Date("2026-12-27T23:59:58Z"));
    expect(slugs(latest?.rows)).toEqual(["new", "sun"]);
    expect(past).toEqual([]);
  });

  it("labels a week by its Monday, with the year only when it differs", () => {
    expect(weekLabel(new Date("2026-12-21T00:00:00Z"), new Date("2026-12-25T00:00:00Z"))).toBe("Dec 21");
    expect(weekLabel(new Date("2026-12-28T00:00:00Z"), new Date("2027-01-05T00:00:00Z"))).toBe("Dec 28, 2026");
  });

  it("a news story is in one week only, that of its latest report, with the most covered first", () => {
    const item = (id: number, topic: string, source: string, sort_at: string): NewsItem => ({ id, topic, source, sort_at, url: `https://example.com/${id}`, title: topic, published_at: null, summary: "s", attack: null });
    const now = new Date("2026-12-25T00:00:00Z");
    const stories = groupNews(
      [
        item(1, "running", "A", "2026-12-18T00:00:00Z"),
        item(2, "running", "B", "2026-12-22T00:00:00Z"),
        item(3, "new", "A", "2026-12-24T00:00:00Z"),
        item(4, "older", "A", "2026-12-16T00:00:00Z"),
        item(5, "oldest", "A", "2026-06-02T00:00:00Z"),
      ],
      { now, days: Infinity, limit: Infinity },
    );
    const { latest, past } = split(stories, now, (s) => s.latest);
    expect(latest?.rows.map((s) => s.key)).toEqual(["running", "new"]);
    expect(past.map((w) => w.rows.map((s) => s.key))).toEqual([["older"], ["oldest"]]);
  });
});

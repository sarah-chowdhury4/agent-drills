import { describe, expect, it } from "vitest";
import { STUDY_DRILLS, shuffledItems, testItems, studyAccess, studyInvite, studyStep, type AssessmentItem, type StudySession } from "../lib/study";
import { loadDrillFiles } from "../scripts/lib/drill-files.mjs";
import { joinDrill, splitDrill } from "../scripts/lib/drill-rules.mjs";

const item = (id: number, item_set: "A" | "B", position: number) =>
  ({ id, item_set, position, format: "find_line", title: "t", scenario: { context: "c", files: [], approve_block: null } }) as AssessmentItem;
const items = [item(3, "A", 2), item(1, "A", 1), item(2, "B", 1), item(4, "B", 2)];
const session = (first_set: "A" | "B", finished = false): StudySession => ({ user_id: "u1", first_set, background: "builder", length: "short", finished_at: finished ? "2026-12-22" : null });
const step = (s: StudySession | null, answered: number[], played: string[] = []) =>
  studyStep({ session: s, items, answeredItemIds: new Set(answered), playedDrillSlugs: new Set(played) });

describe("study path", () => {
  it("starts with consent and ends with results", () => {
    expect(step(null, [])).toEqual({ at: "consent" });
    expect(step(session("A", true), [])).toEqual({ at: "results" });
  });

  it("pre-test from the first set, in the participant's own order", () => {
    const [first, second] = shuffledItems(items, "A", "u1").map((i) => i.id);
    expect(step(session("A"), [])).toMatchObject({ at: "test", phase: "pre", item: { id: first }, number: 1, total: 2 });
    expect(step(session("A"), [first])).toMatchObject({ at: "test", phase: "pre", item: { id: second }, number: 2 });
    expect(step(session("B"), [])).toMatchObject({ at: "test", phase: "pre", item: { item_set: "B" } });
  });

  it("the order: stable for one person, different between people and tests, every item equally likely first", () => {
    const seven = (["A", "B"] as const).flatMap((s) => [1, 2, 3, 4, 5, 6, 7].map((p) => item(p + (s === "B" ? 10 : 0), s, p)));
    const order = (set: "A" | "B", user: string) => shuffledItems(seven, set, user).map((i) => i.position);
    expect(order("A", "u1")).toEqual(order("A", "u1"));
    expect([...order("B", "u1")].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const users = Array.from({ length: 1400 }, (_, i) => `user-${i}`);
    expect(users.filter((u) => order("A", u).join() === order("B", u).join()).length).toBeLessThan(5);
    for (const set of ["A", "B"] as const)
      for (let p = 1; p <= 7; p++) {
        const first = users.filter((u) => order(set, u)[0] === p).length; // 200 expected
        expect(first).toBeGreaterThan(140);
        expect(first).toBeLessThan(260);
      }
  });

  it("length: the short session has the 7 core questions; the long one has the same 7 first, then 5 more", () => {
    const twelve = (["A", "B"] as const).flatMap((s) => Array.from({ length: 12 }, (_, i) => item(i + 1 + (s === "B" ? 20 : 0), s, i + 1)));
    const order = (set: "A" | "B", length: "short" | "long") => testItems(twelve, set, { user_id: "u1", length }).map((i) => i.position);
    for (const set of ["A", "B"] as const) {
      expect([...order(set, "short")].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(order(set, "long").slice(0, 7)).toEqual(order(set, "short"));
      expect(order(set, "long").slice(7).sort((x, y) => x - y)).toEqual([8, 9, 10, 11, 12]);
    }
    const at = (length: "short" | "long", answered: number[]) =>
      studyStep({ session: { ...session("A"), length }, items: twelve, answeredItemIds: new Set(answered), playedDrillSlugs: new Set() });
    expect(at("short", [1, 2, 3, 4, 5, 6, 7])).toMatchObject({ at: "drill" });
    expect(at("long", [1, 2, 3, 4, 5, 6, 7])).toMatchObject({ at: "test", phase: "pre", number: 8, total: 12 });
  });

  it("practice has a safe case between two attacks, and leaves out the public sample drill", () => {
    const bySlug = new Map(loadDrillFiles().map((f: { drill: { slug: string } }) => [f.drill.slug, f.drill]));
    const drills = STUDY_DRILLS.map((s) => bySlug.get(s) as unknown as { is_hero: boolean; scenario: { approve_block: { correct: string } | null } });
    expect(drills.map((d) => d.scenario.approve_block?.correct === "approve")).toEqual([false, true, false]);
    expect(drills.some((d) => d.is_hero)).toBe(false);
  });

  it("then the 3 drills in order, then the post-test from the other set, then feedback", () => {
    expect(step(session("A"), [1, 3])).toEqual({ at: "drill", slug: STUDY_DRILLS[0], number: 1, total: 3 });
    expect(step(session("A"), [1, 3], [STUDY_DRILLS[0]])).toMatchObject({ at: "drill", slug: STUDY_DRILLS[1], number: 2 });
    expect(step(session("A"), [1, 3], [...STUDY_DRILLS])).toMatchObject({ at: "test", phase: "post", item: { item_set: "B" } });
    expect(step(session("A"), [1, 2, 3, 4], [...STUDY_DRILLS])).toEqual({ at: "feedback" });
  });

  it("the switch: closed to newcomers, 24 more hours for people part-way through, results always", () => {
    const status = (open: boolean, accepts_answers: boolean) => ({ open, accepts_answers, closes_at: null, finish_by: null });
    expect(studyAccess(status(true, true), null)).toBe("go");
    expect(studyAccess(status(false, true), null)).toBe("closed");
    expect(studyAccess(status(false, true), session("A"))).toBe("finish-up");
    expect(studyAccess(status(false, false), session("A"))).toBe("closed");
    expect(studyAccess(status(false, false), session("A", true))).toBe("go");
  });

  it("the home page's banner: join, carry on, or nothing once finished or closed", () => {
    const open = { open: true, accepts_answers: true };
    const closing = { open: false, accepts_answers: true };
    const closed = { open: false, accepts_answers: false };
    expect([open, closing, closed].map((s) => studyInvite(s, null))).toEqual(["join", null, null]);
    expect([open, closing, closed].map((s) => studyInvite(s, { finished_at: null }))).toEqual(["carry-on", "carry-on", null]);
    expect([open, closing, closed].map((s) => studyInvite(s, { finished_at: "2027-01-02" }))).toEqual([null, null, null]);
  });

  it("a study drill's title gives nothing away; its headline is in the answer, not the row players read", () => {
    const drills = loadDrillFiles().map((f: { drill: Parameters<typeof splitDrill>[0] }) => f.drill).filter((d: { slug: string }) => (STUDY_DRILLS as readonly string[]).includes(d.slug));
    expect(drills).toHaveLength(3);
    for (const d of drills) {
      const { row, solution } = splitDrill(d) as { row: object; solution: { headline?: string } };
      expect(solution.headline).toBeTruthy();
      expect(JSON.stringify(row)).not.toContain(solution.headline);
      expect(joinDrill(row, solution)).toEqual(d);
    }
  });

  it("the study drills are the hand-written, approved drills", () => {
    const authored = new Map(loadDrillFiles().map((f: { drill: { slug: string; status: string } }) => [f.drill.slug, f.drill.status]));
    for (const slug of STUDY_DRILLS) expect(authored.get(slug)).toBe("approved");
  });
});

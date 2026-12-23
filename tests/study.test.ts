import { describe, expect, it } from "vitest";
import { STUDY_DRILLS, studyAccess, studyStep, type AssessmentItem, type StudySession } from "../lib/study";
import { loadDrillFiles } from "../scripts/lib/drill-files.mjs";
import { joinDrill, splitDrill } from "../scripts/lib/drill-rules.mjs";

const item = (id: number, item_set: "A" | "B", position: number) =>
  ({ id, item_set, position, format: "find_line", title: "t", scenario: { context: "c", files: [], approve_block: null } }) as AssessmentItem;
// Out of order on purpose: the step sorts by position.
const items = [item(3, "A", 2), item(1, "A", 1), item(2, "B", 1), item(4, "B", 2)];
const session = (first_set: "A" | "B", finished = false): StudySession => ({ first_set, background: "builder", finished_at: finished ? "2026-12-22" : null });
const step = (s: StudySession | null, answered: number[], played: string[] = []) =>
  studyStep({ session: s, items, answeredItemIds: new Set(answered), playedDrillSlugs: new Set(played) });

describe("study path", () => {
  it("starts with consent and ends with results", () => {
    expect(step(null, [])).toEqual({ at: "consent" });
    expect(step(session("A", true), [])).toEqual({ at: "results" });
  });

  it("pre-test from the first set, in position order", () => {
    expect(step(session("A"), [])).toMatchObject({ at: "test", phase: "pre", item: { id: 1 }, number: 1, total: 2 });
    expect(step(session("A"), [1])).toMatchObject({ at: "test", phase: "pre", item: { id: 3 }, number: 2 });
    expect(step(session("B"), [])).toMatchObject({ at: "test", phase: "pre", item: { id: 2 } });
  });

  it("then the 3 drills in order, then the post-test from the other set, then feedback", () => {
    expect(step(session("A"), [1, 3])).toEqual({ at: "drill", slug: STUDY_DRILLS[0], number: 1, total: 3 });
    expect(step(session("A"), [1, 3], [STUDY_DRILLS[0]])).toMatchObject({ at: "drill", slug: STUDY_DRILLS[1], number: 2 });
    expect(step(session("A"), [1, 3], [...STUDY_DRILLS])).toMatchObject({ at: "test", phase: "post", item: { id: 2 } });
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

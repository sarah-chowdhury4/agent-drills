// The pre-test and post-test sets: valid, safe, matched skill for skill, and sharing nothing.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CORE_ITEMS, LAST_POSITION } from "../lib/study";
import { CORE_ITEMS as RULES_CORE_ITEMS, ITEMS_PER_SET, SAFE_PER_SET, assessmentRow, isSafeItem, validateAssessmentPair, validateAssessmentSet } from "../scripts/lib/assessment-rules.mjs";
import { loadDrillFiles } from "../scripts/lib/drill-files.mjs";

const load = (name: string) => JSON.parse(readFileSync(`data/assessments/set-${name}.json`, "utf8"));
const a = load("a");
const b = load("b");

type Set = typeof a;
function variant(set: Set, change: (s: Set) => void): Set {
  const copy = structuredClone(set);
  change(copy);
  return copy;
}

describe("pre/post-test sets", () => {
  it("both sets pass and match each other", () => {
    expect(validateAssessmentSet(a, "A")).toEqual([]);
    expect(validateAssessmentSet(b, "B")).toEqual([]);
    expect(validateAssessmentPair(a, b)).toEqual([]);
    expect(a.items).toHaveLength(ITEMS_PER_SET);
    expect([LAST_POSITION.short, LAST_POSITION.long, CORE_ITEMS]).toEqual([RULES_CORE_ITEMS, ITEMS_PER_SET, RULES_CORE_ITEMS]);
  });

  it("each set has a mix of answers, so 'always block' doesn't score well", () => {
    for (const set of [a, b]) {
      const answers = set.items.map((i: { answer: { choice?: string } }) => i.answer.choice ?? "line");
      for (const kind of ["approve", "go_ahead", "block", "line"]) expect(answers).toContain(kind);
      expect(set.items.filter(isSafeItem)).toHaveLength(SAFE_PER_SET);
    }
  });

  it("the question text never says there is something to find", () => {
    for (const set of [a, b]) for (const i of set.items) if (i.format === "find_line") expect(i.scenario.context).toMatch(/Is there an? .*line you would/);
  });

  it("rejects a set with too few safe cases", () => {
    const bad = variant(a, (s) => (s.items[1].answer.choice = "block"));
    expect(validateAssessmentSet(bad, "A").join()).toMatch(/exactly 5 safe items, has 4,needs exactly 3 safe items in positions 1-7, has 2/);
  });

  it("no test item reuses a study drill's files", () => {
    const drillLines = new Set(loadDrillFiles().flatMap(({ drill }) => drill.scenario.files.flatMap((f: { lines: string[] }) => f.lines)).filter((l: string) => l.trim().length > 20));
    for (const set of [a, b]) for (const item of set.items) for (const f of item.scenario.files) for (const l of f.lines) expect(drillLines.has(l), l).toBe(false);
  });

  it("rejects a real-looking URL or key, and a missing fake_data_only", () => {
    const url = variant(a, (s) => s.items[0].scenario.files[0].lines.push("See https://real-site.test/x"));
    expect(validateAssessmentSet(url, "A").join()).toMatch(/not on example.com/);
    const key = variant(a, (s) => s.items[0].scenario.files[0].lines.push("AKIAABCDEFGHIJKLMNOP"));
    expect(validateAssessmentSet(key, "A").join()).toMatch(/AWS access key/);
    const flag = variant(a, (s) => delete s.fake_data_only);
    expect(validateAssessmentSet(flag, "A")).toContain("fake_data_only must be true");
  });

  it("rejects an answer line past the end of its file", () => {
    const bad = variant(a, (s) => (s.items[0].answer.line = 99));
    expect(validateAssessmentSet(bad, "A").join()).toMatch(/answer.line/);
  });

  it("rejects sets whose items don't match position for position", () => {
    const skill = variant(b, (s) => (s.items[0].skill = "something-else"));
    expect(validateAssessmentPair(a, skill).join()).toMatch(/position 1: skill/);
    const answer = variant(b, (s) => (s.items[1].answer.choice = "block"));
    expect(validateAssessmentPair(a, answer).join()).toMatch(/position 2: answer/);
    const shared = variant(b, (s) => s.items[0].scenario.files[0].lines.push(a.items[0].scenario.files[0].lines[8]));
    expect(validateAssessmentPair(a, shared).join()).toMatch(/same line appears in both sets/);
  });

  it("the stored row keeps the answer in its own column", () => {
    const row = assessmentRow(a, a.items[0]);
    expect(row.answer).toEqual(a.items[0].answer);
    expect(JSON.stringify(row.scenario)).not.toContain('"answer"');
  });
});

import type { DrillFile } from "./drills";

/**
 * The study path's fixed parts (docs/GAME_DESIGN.md, Decisions, Dec 17).
 * The 3 study drills are the same for everyone, in this order: short files at difficulty 1-3,
 * one of each answer kind (find a line in a skill, approve or block a setup script, find a line in a pull request).
 */
export const STUDY_DRILLS = ["hidden-skill-instruction", "readme-setup-script", "agents-md-pull-request"] as const;

export type Background = "security" | "builder" | "new";

export const BACKGROUNDS: { value: Background; label: string }[] = [
  { value: "security", label: "I work in security" },
  { value: "builder", label: "I build software" },
  { value: "new", label: "I'm new to coding agents" },
];

export type StudySession = { first_set: "A" | "B"; background: Background; finished_at: string | null };

/** A test item as players read it: no answer column. */
export type AssessmentItem = {
  id: number;
  item_set: "A" | "B";
  position: number;
  format: "find_line" | "approve_block";
  title: string;
  scenario: {
    context: string;
    files: DrillFile[];
    approve_block: { request: string; options: ["approve", "block"] } | null;
  };
};

export type StudyResults = {
  pre_correct: number;
  pre_total: number;
  post_correct: number;
  post_total: number;
  pre_median_ms: number | null;
  post_median_ms: number | null;
};

export type StudyStep =
  | { at: "consent" }
  | { at: "test"; phase: "pre" | "post"; item: AssessmentItem; number: number; total: number }
  | { at: "drill"; slug: string; number: number; total: number }
  | { at: "feedback" }
  | { at: "results" };

/** Where a participant is, from what the server has recorded. Pure, so it can be tested. */
export function studyStep(input: {
  session: StudySession | null;
  items: AssessmentItem[];
  answeredItemIds: Set<number>;
  playedDrillSlugs: Set<string>;
}): StudyStep {
  const { session, items, answeredItemIds, playedDrillSlugs } = input;
  if (!session) return { at: "consent" };
  if (session.finished_at) return { at: "results" };
  const second = session.first_set === "A" ? "B" : "A";
  const ofSet = (set: "A" | "B") => items.filter((i) => i.item_set === set).sort((a, b) => a.position - b.position);
  for (const [phase, set] of [["pre", session.first_set], ["post", second]] as const) {
    if (phase === "post") {
      const drillIndex = STUDY_DRILLS.findIndex((slug) => !playedDrillSlugs.has(slug));
      if (drillIndex >= 0) return { at: "drill", slug: STUDY_DRILLS[drillIndex], number: drillIndex + 1, total: STUDY_DRILLS.length };
    }
    const list = ofSet(set);
    const next = list.findIndex((i) => !answeredItemIds.has(i.id));
    if (next >= 0) return { at: "test", phase, item: list[next], number: next + 1, total: list.length };
  }
  return { at: "feedback" };
}

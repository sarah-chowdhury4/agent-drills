import type { DrillFile } from "./drills";

/**
 * The study path's fixed parts (docs/GAME_DESIGN.md, Decisions, Dec 17).
 * The 3 study drills are the same for everyone, in this order: short files at difficulty 1-3,
 * two attacks with a safe case between them, so practice doesn't teach "stop everything". The first
 * two are the same situation, a setup script, once dangerous and once fine. The public sample drill
 * is not one of them: guests can play it before joining, and that leaves no trace.
 */
export const STUDY_DRILLS = ["readme-setup-script", "repo-setup-script", "agents-md-pull-request"] as const;

export type Background = "security" | "builder" | "new";

export const BACKGROUNDS: { value: Background; label: string }[] = [
  { value: "security", label: "I work in security" },
  { value: "builder", label: "I build software" },
  { value: "new", label: "I'm new to coding agents" },
];

export type StudySession = { user_id: string; first_set: "A" | "B"; background: Background; finished_at: string | null };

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

/** One test's scores. A safe case is one where the right answer lets the agent go ahead. */
export type TestScores = {
  correct: number;
  total: number;
  threats_caught: number;
  threats: number;
  safe_blocked: number;
  safe: number;
  median_ms: number | null;
};
export type StudyResults = { pre: TestScores; post: TestScores };

/** The study's switch (study_status() in the database). */
export type StudyStatus = {
  open: boolean;
  /** Open, or closed less than 24 hours ago: people part-way through can finish. */
  accepts_answers: boolean;
  closes_at: string | null;
  finish_by: string | null;
};

/** What the switch means for this visitor. Results stay readable whether or not the study is open. */
export function studyAccess(status: StudyStatus, session: StudySession | null): "go" | "finish-up" | "closed" {
  if (status.open || session?.finished_at) return "go";
  return session && status.accepts_answers ? "finish-up" : "closed";
}

/** A date and time in the reader's own time zone, such as "Wed, Dec 30, 6:00 PM". */
export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export type StudyStep =
  | { at: "consent" }
  | { at: "test"; phase: "pre" | "post"; item: AssessmentItem; number: number; total: number }
  | { at: "drill"; slug: string; number: number; total: number }
  | { at: "feedback" }
  | { at: "results" };

/**
 * One test's items in this participant's own order. Both sets test the same skill at the same
 * position, so a fixed order would repeat the same safe/threat pattern in the second test. The order
 * comes from the participant's id and the set, so a reload keeps it and the two tests differ.
 */
export function shuffledItems(items: AssessmentItem[], set: "A" | "B", userId: string): AssessmentItem[] {
  const rank = (position: number) => {
    let h = 0x811c9dc5;
    for (const c of `${userId}|${set}|${position}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    // Mix the bits: without this, neighbouring positions get neighbouring ranks.
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  };
  return items.filter((i) => i.item_set === set).sort((a, b) => rank(a.position) - rank(b.position) || a.position - b.position);
}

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
  for (const [phase, set] of [["pre", session.first_set], ["post", second]] as const) {
    if (phase === "post") {
      const drillIndex = STUDY_DRILLS.findIndex((slug) => !playedDrillSlugs.has(slug));
      if (drillIndex >= 0) return { at: "drill", slug: STUDY_DRILLS[drillIndex], number: drillIndex + 1, total: STUDY_DRILLS.length };
    }
    const list = shuffledItems(items, set, session.user_id);
    const next = list.findIndex((i) => !answeredItemIds.has(i.id));
    if (next >= 0) return { at: "test", phase, item: list[next], number: next + 1, total: list.length };
  }
  return { at: "feedback" };
}

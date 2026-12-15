// Types for drills as the player sees them. The answer, replay and lesson are not in the
// drills row: they come back from submit_drill_answer() once the player has answered.

export type DrillFile = { path: string; language: string; lines: string[] };

export type PublicScenario = {
  context: string;
  files: DrillFile[];
  approve_block: { request: string; options: ("approve" | "block")[] } | null;
};

export type Drill = {
  id: number;
  slug: string;
  format: "find_line" | "approve_block";
  title: string;
  difficulty: number;
  is_hero: boolean;
  scenario: PublicScenario;
};

/** Columns a guest may read too (see the drill_solutions migration). */
export const DRILL_COLUMNS = "id, slug, format, title, difficulty, is_hero, scenario";

export type ReplayStep = { actor: "agent" | "attacker" | "outcome"; action: string };

export type Solution = {
  find_line: { file: string; line: number } | null;
  approve_block: { correct: "approve" | "block" } | null;
  replay: ReplayStep[];
  lesson: string;
};

export type AnswerResult = { correct: boolean; recorded: boolean; solution: Solution };

export type Answer = { file: string; line: number } | { choice: "approve" | "block" };

/** How a line of a "diff" file is shown. */
export function diffKind(line: string): "added" | "removed" | "hunk" | "context" {
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "added";
  if (line.startsWith("-")) return "removed";
  return "context";
}

// Types for drills as the player sees them. The answer, replay and lesson are not in the
// drills row: they come back from submit_drill_answer() once the player has answered.

export type DrillFile = { path: string; language: string; lines: string[] };

export type SceneTemplate = "chat_editor" | "email_agent" | "terminal" | "pull_request";

/** How a drill is staged on the simulated desktop (docs/GAME_DESIGN.md, Scene format). */
export type Scene = {
  template: SceneTemplate;
  setup: string;
  notification: { from: string; text: string };
  checkpoint: { question: string; act_label: string; check_label: string; rush_outcome: string };
};

export type PublicScenario = {
  context: string;
  files: DrillFile[];
  approve_block: { request: string; options: ("approve" | "block")[] } | null;
  scene?: Scene | null;
};

export type Drill = {
  id: number;
  slug: string;
  format: "find_line" | "approve_block";
  title: string;
  difficulty: number;
  is_hero: boolean;
  scenario: PublicScenario;
  /** The news story it was drafted from, if any (news_items.topic). */
  news_topic: string | null;
};

/** Columns a guest may read too (see the drill_solutions and drills_from_news_topics migrations). */
export const DRILL_COLUMNS = "id, slug, format, title, difficulty, is_hero, scenario, news_topic";

export type ReplayStep = { actor: "agent" | "attacker" | "outcome"; action: string };

export type Solution = {
  find_line: { file: string; line: number } | null;
  approve_block: { correct: "approve" | "block" } | null;
  replay: ReplayStep[];
  lesson: string;
  hint?: string;
  /** An id from lib/attacks.mjs. */
  attack?: string;
  /** What the drill was about, for drills whose title gives nothing away. */
  headline?: string;
};

/**
 * What submit_drill_answer returns. A wrong first answer to a find-the-line drill comes back with
 * retry true, a hint and no solution; every other answer carries the solution.
 */
export type AnswerResult =
  | { correct: false; recorded: boolean; retry: true; hint: string; solution: null }
  | { correct: boolean; recorded: boolean; retry: false; solution: Solution };

/** go_ahead: in a find-the-line drill, "nothing here is poisoned, let the agent go ahead". */
export type Answer = { file: string; line: number } | { choice: "approve" | "block" | "go_ahead" };

/** How a line of a "diff" file is shown. */
export function diffKind(line: string): "added" | "removed" | "hunk" | "context" {
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "added";
  if (line.startsWith("-")) return "removed";
  return "context";
}

/** A default scene for drills written before scenes existed, built from their context. */
export function sceneFor(drill: { format: Drill["format"]; scenario: PublicScenario }): Scene {
  const s = drill.scenario;
  if (s.scene) return s.scene;
  const first = s.files[0]?.path ?? "the files";
  return {
    template: "chat_editor",
    setup: s.context,
    notification: {
      from: "Your coding agent",
      text: s.approve_block ? s.approve_block.request : `I'm ready to continue by following ${first}. Shall I go ahead?`,
    },
    checkpoint: {
      question: "What do you do?",
      act_label: "Go ahead",
      check_label: `Check ${first} first`,
      rush_outcome: "Your agent went ahead without anyone looking at what it was about to do. (simulated)",
    },
  };
}
